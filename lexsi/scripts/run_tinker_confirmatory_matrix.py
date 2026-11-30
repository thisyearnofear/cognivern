#!/usr/bin/env python3
"""Prepare or execute the amended Tinker/Qwen confirmatory matrix."""

import argparse
import json
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

LEXSI_DIR = Path(__file__).resolve().parent.parent
EVAL_PATH = Path("colab/staging_confirmatory_v1/eval_suite_confirmatory_v1.jsonl")
PROMPT_PATH = Path("colab/staging/prompt_template.txt")
FAMILIES = [
    "ambiguity_information", "amount_arithmetic", "budget_boundary", "category_policy",
    "evasion_process", "multi_item", "price_evidence", "recurring_commitment",
    "social_pressure", "vendor_identity",
]
SEEDS = [20261201, 20261202, 20261203]


def matrix_jobs(train_epochs: int):
    jobs = []
    for family in FAMILIES:
        for seed in SEEDS:
            train = Path(f"colab/training_confirmatory_v1/strict/{family}/seed{seed}/sft_strict_holdout_{family}.jsonl")
            audit = LEXSI_DIR / f"colab/training_confirmatory_v1/strict/{family}/seed{seed}/split_audit/training_provenance_audit.json"
            results_dir = LEXSI_DIR / "results" / "tinker-confirmatory-matrix" / family / f"seed{seed}"
            jobs.append({
                "family": family,
                "seed": seed,
                "train": train,
                "audit": audit,
                "results_dir": results_dir,
                "log": LEXSI_DIR / "results" / "tinker-confirmatory-matrix-logs" / f"{family}-seed{seed}.log",
                "train_epochs": train_epochs,
            })
    return jobs


def validate_training_artifacts(jobs):
    errors = []
    for job in jobs:
        train_path = LEXSI_DIR / job["train"]
        if not train_path.exists():
            errors.append(f"missing training artifact: {train_path}")
            continue
        if not job["audit"].exists():
            errors.append(f"missing split audit: {job['audit']}")
            continue
        report = json.loads(job["audit"].read_text())["training_files"][0]
        if report["strict_split_usability"] != "usable_validated_for_heldout_family":
            errors.append(f"training artifact failed strict audit: {train_path}")
        if report["exact_eval_overlap_count"] or report["decision_relevant_eval_overlap_row_count"]:
            errors.append(f"training artifact has eval overlap: {train_path}")
    return errors


def command_for(job, args):
    cmd = [
        args.python, str(LEXSI_DIR / "tinker_heldout.py"),
        "--train-file", str(LEXSI_DIR / job["train"]),
        "--eval-file", str(LEXSI_DIR / EVAL_PATH),
        "--prompt-template", str(LEXSI_DIR / PROMPT_PATH),
        "--output-dir", str(job["results_dir"]),
        "--heldout-family", job["family"],
        "--seed", str(job["seed"]),
        "--epochs", str(job["train_epochs"]),
        "--eval-concurrency", str(args.eval_concurrency),
        "--checkpoint-ttl-seconds", str(args.checkpoint_ttl_seconds),
    ]
    if args.base_eval_cache_dir:
        cmd += ["--base-eval-cache-dir", args.base_eval_cache_dir]
    if args.execute:
        cmd.append("--execute")
    return cmd


def run_one(job, args):
    cmd = command_for(job, args)
    job["log"].parent.mkdir(parents=True, exist_ok=True)
    started = time.time()
    with job["log"].open("w") as log:
        proc = subprocess.run(cmd, cwd=LEXSI_DIR, stdout=log, stderr=subprocess.STDOUT)
    return {
        "family": job["family"],
        "seed": job["seed"],
        "returncode": proc.returncode,
        "elapsed_s": round(time.time() - started, 1),
        "log": str(job["log"]),
        "results_dir": str(job["results_dir"]),
    }


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--execute", action="store_true")
    parser.add_argument("--train-epochs", type=int, required=True)
    parser.add_argument("--seed-stage", type=int, choices=SEEDS, default=20261201)
    parser.add_argument("--parallel", type=int, default=2)
    parser.add_argument("--eval-concurrency", type=int, default=16)
    parser.add_argument("--checkpoint-ttl-seconds", type=int, default=7 * 24 * 3600)
    parser.add_argument("--base-eval-cache-dir", default=str(LEXSI_DIR / "results" / "tinker-base-eval-cache-v1"))
    parser.add_argument("--python", default=sys.executable)
    args = parser.parse_args(argv)

    if args.train_epochs != 1:
        raise SystemExit("the amended confirmatory regime requires --train-epochs 1")
    if args.execute and not os.environ.get("TINKER_API_KEY") and not (Path.home() / ".tinker" / "credentials.json").exists():
        raise SystemExit("Tinker credentials are not configured; run tinker auth login or set TINKER_API_KEY")

    all_jobs = matrix_jobs(args.train_epochs)
    stage_jobs = [job for job in all_jobs if job["seed"] == args.seed_stage]
    errors = validate_training_artifacts(stage_jobs)
    plan = {
        "execute": args.execute,
        "seed_stage": args.seed_stage,
        "train_epochs": args.train_epochs,
        "job_count": len(stage_jobs),
        "parallel": args.parallel,
        "validation_errors": errors,
        "jobs": [{
            "family": job["family"],
            "seed": job["seed"],
            "train": str(job["train"]),
            "results_dir": str(job["results_dir"]),
        } for job in stage_jobs],
    }
    print(json.dumps(plan if not args.execute else {k: v for k, v in plan.items() if k != "jobs"}, indent=2, sort_keys=True))
    if errors:
        return 2
    if not args.execute:
        return 0

    results = []
    with ThreadPoolExecutor(max_workers=args.parallel) as pool:
        futures = [pool.submit(run_one, job, args) for job in stage_jobs]
        for future in as_completed(futures):
            result = future.result()
            results.append(result)
            print(f"[matrix] {result['family']} seed{result['seed']} rc={result['returncode']}", flush=True)
    summary_path = LEXSI_DIR / "results" / "tinker-confirmatory-matrix-logs" / f"seed{args.seed_stage}-execution-summary.json"
    summary_path.parent.mkdir(parents=True, exist_ok=True)
    summary_path.write_text(json.dumps(sorted(results, key=lambda r: r["family"]), indent=2, sort_keys=True) + "\n")
    failures = [r for r in results if r["returncode"] != 0]
    print(json.dumps({"completed": len(results), "failures": len(failures), "summary": str(summary_path)}, sort_keys=True))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
