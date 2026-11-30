#!/usr/bin/env python3
"""Host-side controller for one staged Tinker confirmatory seed matrix."""

import argparse
import hashlib
import json
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STATE_PATH = ROOT / "matrix_state.json"
MAX_ATTEMPTS = 3
STATE_LOCK = threading.Lock()


def utcnow():
    return datetime.now(timezone.utc).isoformat()


def write_json(path: Path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n")
    tmp.replace(path)


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_state():
    if STATE_PATH.exists():
        try:
            return json.loads(STATE_PATH.read_text())
        except Exception:
            pass
    return {"status": "running", "started_at": utcnow(), "jobs": {}}


def update_state(status=None, **fields):
    with STATE_LOCK:
        state = load_state()
        if status is not None:
            state["status"] = status
        state.update(fields)
        state["updated_at"] = utcnow()
        write_json(STATE_PATH, state)


def update_job(family, **fields):
    with STATE_LOCK:
        state = load_state()
        job_state = state.setdefault("jobs", {}).setdefault(family, {})
        job_state.update(fields)
        job_state["updated_at"] = utcnow()
        state["updated_at"] = utcnow()
        write_json(STATE_PATH, state)


def output_dir_for(job):
    return ROOT / "jobs" / job["family"] / "output"


def artifact_complete(job):
    return (output_dir_for(job) / "artifact_manifest.json").exists()


def command_for(job, matrix):
    output_dir = output_dir_for(job)
    return [
        sys.executable,
        str(ROOT / "tinker_heldout.py"),
        "--train-file", str(ROOT / "data" / "train" / job["train_file"]),
        "--eval-file", str(ROOT / "data" / "eval.jsonl"),
        "--prompt-template", str(ROOT / "data" / "prompt_template.txt"),
        "--output-dir", str(output_dir),
        "--heldout-family", job["family"],
        "--seed", str(matrix["seed"]),
        "--epochs", str(matrix["epochs"]),
        "--eval-concurrency", str(matrix["eval_concurrency"]),
        "--state-checkpoint-every", str(matrix["state_checkpoint_every"]),
        "--checkpoint-ttl-seconds", str(matrix["checkpoint_ttl_seconds"]),
        "--base-eval-cache-dir", str(ROOT / "base_eval_cache"),
        "--execute",
    ]


def run_job(job, matrix):
    family = job["family"]
    if artifact_complete(job):
        update_job(family, status="complete", note="artifact manifest already present")
        return {"family": family, "ok": True, "attempts": 0, "already_complete": True}

    started = time.time()
    cmd = command_for(job, matrix)
    log_path = ROOT / "jobs" / family / "harness.log"
    log_path.parent.mkdir(parents=True, exist_ok=True)
    last_returncode = None
    for attempt in range(1, MAX_ATTEMPTS + 1):
        update_job(family, status="running", attempt=attempt, elapsed_s=round(time.time() - started, 1))
        with log_path.open("a") as log:
            log.write(f"\n--- matrix harness start {utcnow()} attempt={attempt} ---\n")
            log.flush()
            proc = subprocess.run(cmd, cwd=ROOT, stdout=log, stderr=subprocess.STDOUT)
            log.write(f"--- matrix harness exit {utcnow()} rc={proc.returncode} ---\n")
        last_returncode = proc.returncode
        if artifact_complete(job):
            update_job(
                family,
                status="complete",
                attempts=attempt,
                elapsed_s=round(time.time() - started, 1),
                artifact_manifest_sha256=sha256_file(output_dir_for(job) / "artifact_manifest.json"),
                harness_returncode=proc.returncode,
                note="artifact manifest present; harness post-completion nonzero exit does not rerun generation" if proc.returncode != 0 else None,
            )
            return {"family": family, "ok": True, "attempts": attempt, "already_complete": False, "harness_returncode": proc.returncode}
        update_job(
            family,
            status="retry_wait" if attempt < MAX_ATTEMPTS else "failed",
            attempts=attempt,
            last_returncode=last_returncode,
            artifact_manifest_present=artifact_complete(job),
            elapsed_s=round(time.time() - started, 1),
        )
        if attempt < MAX_ATTEMPTS:
            time.sleep(min(180, 30 * attempt))
    return {"family": family, "ok": False, "attempts": MAX_ATTEMPTS, "last_returncode": last_returncode}


def validate_bundle(matrix):
    errors = []
    eval_path = ROOT / "data" / "eval.jsonl"
    prompt_path = ROOT / "data" / "prompt_template.txt"
    if not eval_path.exists():
        errors.append("missing eval.jsonl")
    elif sha256_file(eval_path) != matrix["eval_sha256"]:
        errors.append("eval.jsonl hash mismatch")
    if not prompt_path.exists():
        errors.append("missing prompt_template.txt")
    elif sha256_file(prompt_path) != matrix["prompt_template_sha256"]:
        errors.append("prompt_template.txt hash mismatch")
    for job in matrix["jobs"]:
        train_path = ROOT / "data" / "train" / job["train_file"]
        if not train_path.exists():
            errors.append(f"missing training file for {job['family']}")
        elif sha256_file(train_path) != job["train_sha256"]:
            errors.append(f"training hash mismatch for {job['family']}")
    if sha256_file(ROOT / "tinker_heldout.py") != matrix["harness_sha256"]:
        errors.append("harness hash mismatch")
    return errors


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--validate-only", action="store_true")
    parser.add_argument("--parallel", type=int, default=2)
    args = parser.parse_args(argv)

    matrix = json.loads((ROOT / "matrix_job_manifest.json").read_text())
    errors = validate_bundle(matrix)
    if args.validate_only:
        print(json.dumps({
            "validation": "pass" if not errors else "fail",
            "errors": errors,
            "seed": matrix["seed"],
            "job_count": len(matrix["jobs"]),
        }, indent=2, sort_keys=True))
        return 0 if not errors else 2
    if errors:
        update_state("failed", validation_errors=errors)
        print(json.dumps({"validation": "fail", "errors": errors}, indent=2, sort_keys=True))
        return 2

    update_state("running", seed=matrix["seed"], job_count=len(matrix["jobs"]), parallel=args.parallel)
    incomplete = [job for job in matrix["jobs"] if not artifact_complete(job)]
    if not incomplete:
        update_state("complete", note="all artifact manifests already present")
        return 0

    results = []

    def run_parallel(jobs):
        with ThreadPoolExecutor(max_workers=args.parallel) as pool:
            futures = [pool.submit(run_job, job, matrix) for job in jobs]
            for future in as_completed(futures):
                results.append(future.result())

    cache_ready = (ROOT / "base_eval_cache" / "cache_manifest.json").exists() and (ROOT / "base_eval_cache" / "eval_base.jsonl").exists()
    if cache_ready:
        update_state("running", note="preseeded base eval cache present; skipping warmup serialization")
        run_parallel(incomplete)
    else:
        first, rest = incomplete[0], incomplete[1:]
        first_result = run_job(first, matrix)
        results.append(first_result)
        if not first_result["ok"]:
            update_state("failed", warmup_job=first["family"], note="first incomplete job failed before parallel stage")
            return 1

        cache_ready = (ROOT / "base_eval_cache" / "cache_manifest.json").exists() and (ROOT / "base_eval_cache" / "eval_base.jsonl").exists()
        if rest and not cache_ready:
            update_state("failed", note="base eval cache missing after first completed job; refusing duplicate base eval spend")
            return 1

        if rest:
            run_parallel(rest)

    failures = [result for result in results if not result["ok"]]
    artifact_hashes = {}
    for job in matrix["jobs"]:
        manifest = output_dir_for(job) / "artifact_manifest.json"
        if manifest.exists():
            artifact_hashes[job["family"]] = sha256_file(manifest)
    summary = {
        "seed": matrix["seed"],
        "completed": len(results) - len(failures),
        "failures": len(failures),
        "results": sorted(results, key=lambda row: row["family"]),
        "artifact_manifest_sha256": artifact_hashes,
        "endpoint_metrics_inspected_by_controller": False,
        "updated_at": utcnow(),
    }
    write_json(ROOT / "matrix_controller_summary.json", summary)
    update_state("complete" if not failures else "failed", failures=len(failures), completed=len(results) - len(failures))
    print(json.dumps({"completed": summary["completed"], "failures": len(failures)}, sort_keys=True), flush=True)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
