#!/usr/bin/env python3
"""Prepare or execute the frozen confirmatory Modal matrix.

Default mode is a dry run. Execution redirects Modal logs to files and records
only completion status/manifest metadata locally, so confirmatory metrics are not
inspected during orchestration.
"""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

LEXSI_DIR = Path(__file__).resolve().parent.parent
MODAL_CLI = Path(os.environ.get("MODAL_CLI") or shutil.which("modal") or "modal")
PROFILE = os.environ.get("MODAL_PROFILE_NAME")
EVAL_PATH = Path("colab/staging_confirmatory_v1/eval_suite_confirmatory_v1.jsonl")
CACHE_DIR = "/heldout-confirmatory-base-cache-v1"
BASE_OUT = "/heldout-confirmatory-base-v1"
BATCH_SIZE = "16"


def profile_args() -> list[str]:
    return ["--profile", PROFILE] if PROFILE else []


def load_prereg(path: Path) -> dict:
    return json.loads(path.read_text())


def matrix_jobs(prereg: dict) -> list[dict]:
    families = prereg["family_plan"]["primary_strict_holdout_families"]
    seeds = [str(seed) for seed in prereg["seed_plan"]["replicate_seeds"]]
    jobs = []
    for family in families:
        for seed in seeds:
            train = Path(f"colab/training_confirmatory_v1/strict/{family}/seed{seed}/sft_strict_holdout_{family}.jsonl")
            audit = LEXSI_DIR / f"colab/training_confirmatory_v1/strict/{family}/seed{seed}/split_audit/training_provenance_audit.json"
            jobs.append({
                "family": family,
                "seed": seed,
                "train": train,
                "audit": audit,
                "app": f"lexsi-confirmatory-{family.replace('_', '-')}-s{seed}",
                "out": f"/heldout-confirmatory-{family}-seed{seed}",
                "tag": f"confirmatory-{family}-seed{seed}",
                "log": LEXSI_DIR / "results" / "confirmatory-matrix-logs" / f"{family}-seed{seed}.log",
                "results_dir": LEXSI_DIR / "results" / "confirmatory-matrix" / family / f"seed{seed}",
            })
    return jobs


def validate_training_artifacts(jobs: list[dict]) -> list[str]:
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


def modal_env(job: dict | None, *, base_only: bool, write_cache: bool = False, train_epochs: str) -> dict:
    env = os.environ.copy()
    if job is None:
        tag = "confirmatory-base-v1"
        app = "lexsi-confirmatory-base-v1"
        out = BASE_OUT
        train = Path("colab/training_confirmatory_v1/strict/amount_arithmetic/seed20261201/sft_strict_holdout_amount_arithmetic.jsonl")
        family = "amount_arithmetic"
        seed = "20261201"
    else:
        tag = job["tag"]
        app = job["app"]
        out = job["out"]
        train = job["train"]
        family = job["family"]
        seed = job["seed"]
        train_epochs = job.get("train_epochs", train_epochs)
    env.update({
        "LEXSI_BASE_ONLY": "1" if base_only else "0",
        "LEXSI_WRITE_BASE_CACHE": "1" if write_cache else "0",
        "LEXSI_BASE_EVAL_CACHE_DIR": CACHE_DIR,
        "LEXSI_EVAL_BATCH_SIZE": BATCH_SIZE,
        "LEXSI_PILOT_TAG": tag,
        "LEXSI_PILOT_APP": app,
        "LEXSI_PILOT_OUT": out,
        "LEXSI_PILOT_EVAL": str(EVAL_PATH),
        "LEXSI_PILOT_TRAIN": str(train),
        "LEXSI_HELDOUT_FAMILY": family,
        "LEXSI_TRAIN_SEED": seed,
        "LEXSI_TRAIN_EPOCHS": str(train_epochs),
    })
    return env


def run_modal(command: list[str], env: dict, log_path: Path) -> dict:
    log_path.parent.mkdir(parents=True, exist_ok=True)
    started = time.time()
    with log_path.open("w") as log:
        proc = subprocess.run(command, cwd=LEXSI_DIR, env=env, stdout=log, stderr=subprocess.STDOUT)
    return {
        "returncode": proc.returncode,
        "elapsed_s": round(time.time() - started, 1),
        "log": str(log_path),
    }


def download_artifacts(job: dict) -> dict:
    job["results_dir"].mkdir(parents=True, exist_ok=True)
    command = [
        str(MODAL_CLI), "volume", "get", *profile_args(),
        "lexsi-artifacts", job["out"], str(job["results_dir"]), "--force",
    ]
    log_path = job["log"].with_suffix(".download.log")
    return run_modal(command, os.environ.copy(), log_path)


def validate_remote_cache(prereg: dict) -> dict:
    cache_local = LEXSI_DIR / "results" / "confirmatory-matrix-cache-preflight"
    cache_local.mkdir(parents=True, exist_ok=True)
    manifest_local = cache_local / "cache_manifest.json"
    command = [
        str(MODAL_CLI), "volume", "get", *profile_args(),
        "lexsi-artifacts", f"{CACHE_DIR}/cache_manifest.json", str(manifest_local), "--force",
    ]
    log_path = LEXSI_DIR / "results" / "confirmatory-matrix-logs" / "cache-preflight.log"
    download = run_modal(command, os.environ.copy(), log_path)
    result = {"download": download, "valid": False, "errors": []}
    if download["returncode"] != 0 or not manifest_local.exists():
        result["errors"].append("cache manifest unavailable")
        return result
    manifest = json.loads(manifest_local.read_text())
    config = manifest.get("inference_config", {})
    expected = prereg["inference_harness_freeze"]
    checks = {
        "harness_sha256": expected["harness_sha256"],
        "eval_sha256": prereg["evaluation_freeze"]["sha256"],
        "eval_batch_size": expected["eval_batch_size"],
        "max_new_tokens": expected["max_new_tokens"],
    }
    for key, expected_value in checks.items():
        if config.get(key) != expected_value:
            result["errors"].append(f"cache {key} mismatch: {config.get(key)!r} != {expected_value!r}")
    result["valid"] = not result["errors"]
    result["cache_manifest"] = str(manifest_local)
    return result


def execute_job(job: dict) -> dict:
    command = [str(MODAL_CLI), "run", *profile_args(), "modal_heldout_pilot.py"]
    run = run_modal(command, modal_env(job, base_only=False, train_epochs=job["train_epochs"]), job["log"])
    result = {**{k: str(v) if isinstance(v, Path) else v for k, v in job.items() if k not in {"train", "audit"}}, "run": run}
    if run["returncode"] == 0:
        result["download"] = download_artifacts(job)
    return result


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--prereg", type=Path, default=LEXSI_DIR / "config" / "heldout_preregistration_draft.json")
    parser.add_argument("--execute", action="store_true", help="actually spend Modal compute; default is dry-run")
    parser.add_argument("--skip-base-cache", action="store_true")
    parser.add_argument("--max-concurrency", type=int, default=3)
    parser.add_argument("--train-epochs", choices=("1", "2"), help="training epoch regime selected before launch; required for --execute")
    parser.add_argument("--seeds", help="optional comma-separated replicate-seed subset for staged execution")
    parser.add_argument("--manifest", type=Path, default=LEXSI_DIR / "results" / "confirmatory-matrix-run-manifest.json")
    args = parser.parse_args()

    prereg = load_prereg(args.prereg)
    jobs = matrix_jobs(prereg)
    if args.seeds:
        selected_seeds = {seed.strip() for seed in args.seeds.split(",") if seed.strip()}
        jobs = [job for job in jobs if job["seed"] in selected_seeds]
    train_epochs = str(args.train_epochs) if args.train_epochs else "UNSELECTED"
    for job in jobs:
        job["train_epochs"] = train_epochs
    errors = validate_training_artifacts(jobs)
    if args.execute and args.train_epochs is None:
        errors.append("--train-epochs is required for --execute; the pre-registered epoch decision must be explicit")
    current_harness_sha256 = hashlib.sha256((LEXSI_DIR / "modal_heldout_pilot.py").read_bytes()).hexdigest()
    if current_harness_sha256 != prereg["inference_harness_freeze"]["harness_sha256"]:
        errors.append(
            "harness hash mismatch: current modal_heldout_pilot.py "
            f"{current_harness_sha256} != pre-registered {prereg['inference_harness_freeze']['harness_sha256']}"
        )
    plan = {
        "dry_run": not args.execute,
        "eval_path": str(EVAL_PATH),
        "eval_sha256": prereg["evaluation_freeze"]["sha256"],
        "harness_sha256": prereg["inference_harness_freeze"]["harness_sha256"],
        "batch_size": int(BATCH_SIZE),
        "train_epochs": train_epochs,
        "selected_seeds": sorted({job["seed"] for job in jobs}),
        "base_cache_dir": CACHE_DIR,
        "jobs": [
            {key: (str(value) if isinstance(value, Path) else value) for key, value in job.items() if key != "audit"}
            for job in jobs
        ],
        "validation_errors": errors,
    }
    print(json.dumps({"job_count": len(jobs), "validation_errors": errors, "execute": args.execute}, indent=2))
    if errors:
        return 1
    if not args.execute:
        print(json.dumps(plan, indent=2, sort_keys=True))
        return 0

    args.manifest.parent.mkdir(parents=True, exist_ok=True)
    manifest = {"started_at": time.time(), "plan": plan, "base_cache": None, "runs": []}

    if not args.skip_base_cache:
        base_log = LEXSI_DIR / "results" / "confirmatory-matrix-logs" / "base-cache.log"
        command = [str(MODAL_CLI), "run", *profile_args(), "modal_heldout_pilot.py"]
        manifest["base_cache"] = run_modal(command, modal_env(None, base_only=True, write_cache=True, train_epochs=str(args.train_epochs or "1")), base_log)
        if manifest["base_cache"]["returncode"] != 0:
            args.manifest.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
            return 1

    manifest["cache_preflight"] = validate_remote_cache(prereg)
    args.manifest.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
    if not manifest["cache_preflight"]["valid"]:
        return 1

    with ThreadPoolExecutor(max_workers=args.max_concurrency) as pool:
        futures = {pool.submit(execute_job, job): job for job in jobs}
        for future in as_completed(futures):
            result = future.result()
            manifest["runs"].append(result)
            args.manifest.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")

    args.manifest.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
    failures = [run for run in manifest["runs"] if run["run"]["returncode"] != 0]
    print(json.dumps({"completed": len(manifest["runs"]), "failures": len(failures), "manifest": str(args.manifest)}, indent=2))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
