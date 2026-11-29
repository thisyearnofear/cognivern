#!/usr/bin/env python3
"""Package one staged Tinker confirmatory seed matrix for an SSH control plane."""

import argparse
import hashlib
import json
import os
import shutil
import tarfile
from datetime import datetime, timezone
from pathlib import Path

from package_tinker_ssh_job import REQUIREMENTS

LEXSI_DIR = Path(__file__).resolve().parent.parent
FAMILIES = [
    "ambiguity_information", "amount_arithmetic", "budget_boundary", "category_policy",
    "evasion_process", "multi_item", "price_evidence", "recurring_commitment",
    "social_pressure", "vendor_identity",
]
EVAL_PATH = Path("colab/staging_confirmatory_v1/eval_suite_confirmatory_v1.jsonl")
PROMPT_PATH = Path("colab/staging/prompt_template.txt")
EXPECTED_EVAL_SHA256 = "1aef53f0bd546e5bfb251d9b37b833398d7e6d33587e30dec5fc7f80733370dd"
EXPECTED_PROMPT_SHA256 = "5b600df7e97fdf6d0664d26e2922200710125cf0b3836aee6b0295e9747be2b5"

RUN_MATRIX_SH = r'''#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [ ! -f ../tinker.env ]; then
  echo "missing ../tinker.env with TINKER_API_KEY" >&2
  exit 3
fi
set -a
. ../tinker.env
set +a
if [ ! -x ../venv/bin/python ]; then
  echo "missing ../venv; bootstrap incomplete" >&2
  exit 4
fi
exec ../venv/bin/python matrix_controller.py --parallel "${LEXSI_MATRIX_PARALLEL:-2}"
'''


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def validate_training_artifact(family: str, seed: int):
    train_rel = Path(f"colab/training_confirmatory_v1/strict/{family}/seed{seed}/sft_strict_holdout_{family}.jsonl")
    train_path = LEXSI_DIR / train_rel
    audit_path = LEXSI_DIR / f"colab/training_confirmatory_v1/strict/{family}/seed{seed}/split_audit/training_provenance_audit.json"
    errors = []
    audit_summary = None
    if not train_path.exists():
        errors.append(f"missing training artifact: {train_rel}")
    if not audit_path.exists():
        errors.append(f"missing split audit for {family}")
    else:
        report = json.loads(audit_path.read_text())["training_files"][0]
        audit_summary = {
            "strict_split_usability": report.get("strict_split_usability"),
            "exact_eval_overlap_count": report.get("exact_eval_overlap_count"),
            "decision_relevant_eval_overlap_row_count": report.get("decision_relevant_eval_overlap_row_count"),
        }
        if report["strict_split_usability"] != "usable_validated_for_heldout_family":
            errors.append(f"training artifact failed strict audit: {family}")
        if report["exact_eval_overlap_count"] or report["decision_relevant_eval_overlap_row_count"]:
            errors.append(f"training artifact has eval overlap: {family}")
    return train_rel, train_path, errors, audit_summary


def main(argv=None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=20261201, choices=[20261201, 20261202, 20261203])
    parser.add_argument("--epochs", type=int, default=1)
    parser.add_argument("--eval-concurrency", type=int, default=16)
    parser.add_argument("--state-checkpoint-every", type=int, default=50)
    parser.add_argument("--checkpoint-ttl-seconds", type=int, default=7 * 24 * 3600)
    parser.add_argument("--output-name", default=None)
    args = parser.parse_args(argv)

    if args.epochs != 1:
        raise SystemExit("only the frozen one-epoch regime may be packaged")

    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    name = args.output_name or f"tinker-confirmatory-seed{args.seed}-{stamp}"
    bundle_root = LEXSI_DIR / "results" / "tinker-ssh-matrix-bundles" / name
    if bundle_root.exists():
        raise SystemExit(f"bundle already exists: {bundle_root}")

    errors = []
    jobs = []
    for family in FAMILIES:
        train_rel, train_path, family_errors, audit_summary = validate_training_artifact(family, args.seed)
        errors.extend(family_errors)
        jobs.append({
            "family": family,
            "train_file": f"{family}.jsonl",
            "source_train": str(train_rel),
            "train_sha256": sha256_file(train_path) if train_path.exists() else None,
            "audit_summary": audit_summary,
        })
    eval_path = LEXSI_DIR / EVAL_PATH
    prompt_path = LEXSI_DIR / PROMPT_PATH
    harness_path = LEXSI_DIR / "tinker_heldout.py"
    controller_path = LEXSI_DIR / "ssh_matrix_controller.py"
    for label, path in [("eval", eval_path), ("prompt", prompt_path), ("harness", harness_path), ("controller", controller_path)]:
        if not path.exists():
            errors.append(f"missing {label}: {path}")
    if eval_path.exists() and sha256_file(eval_path) != EXPECTED_EVAL_SHA256:
        errors.append("confirmatory eval hash mismatch")
    if prompt_path.exists() and sha256_file(prompt_path) != EXPECTED_PROMPT_SHA256:
        errors.append("prompt template hash mismatch")
    if errors:
        print(json.dumps({"validation": "fail", "errors": errors}, indent=2, sort_keys=True))
        return 2

    data_dir = bundle_root / "data"
    train_dir = data_dir / "train"
    train_dir.mkdir(parents=True, exist_ok=False)
    for job in jobs:
        shutil.copyfile(LEXSI_DIR / job["source_train"], train_dir / job["train_file"])
    shutil.copyfile(eval_path, data_dir / "eval.jsonl")
    shutil.copyfile(prompt_path, data_dir / "prompt_template.txt")
    shutil.copyfile(harness_path, bundle_root / "tinker_heldout.py")
    shutil.copyfile(controller_path, bundle_root / "matrix_controller.py")
    (bundle_root / "requirements.txt").write_text(REQUIREMENTS)
    (bundle_root / "run_matrix.sh").write_text(RUN_MATRIX_SH)
    os.chmod(bundle_root / "run_matrix.sh", 0o755)

    matrix_manifest = {
        "matrix_type": "tinker_qwen_confirmatory_heldout_family_seed_stage",
        "seed": args.seed,
        "epochs": args.epochs,
        "eval_concurrency": args.eval_concurrency,
        "state_checkpoint_every": args.state_checkpoint_every,
        "checkpoint_ttl_seconds": args.checkpoint_ttl_seconds,
        "eval_sha256": sha256_file(data_dir / "eval.jsonl"),
        "prompt_template_sha256": sha256_file(data_dir / "prompt_template.txt"),
        "harness_sha256": sha256_file(bundle_root / "tinker_heldout.py"),
        "controller_sha256": sha256_file(bundle_root / "matrix_controller.py"),
        "jobs": jobs,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "endpoint_metrics_inspected": False,
    }
    (bundle_root / "matrix_job_manifest.json").write_text(json.dumps(matrix_manifest, indent=2, sort_keys=True) + "\n")

    tar_path = bundle_root.with_suffix(".tar.gz")
    with tarfile.open(tar_path, "w:gz") as tf:
        for path in sorted(bundle_root.rglob("*")):
            tf.add(path, arcname=path.relative_to(bundle_root), recursive=False)
    result = {
        "validation": "pass",
        "seed": args.seed,
        "job_count": len(jobs),
        "bundle_root": str(bundle_root),
        "bundle_tar": str(tar_path),
        "bundle_sha256": sha256_file(tar_path),
        "matrix_manifest_sha256": sha256_file(bundle_root / "matrix_job_manifest.json"),
        "harness_sha256": matrix_manifest["harness_sha256"],
        "controller_sha256": matrix_manifest["controller_sha256"],
        "eval_sha256": matrix_manifest["eval_sha256"],
    }
    record_path = bundle_root.with_suffix(".package.json")
    record_path.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n")
    print(json.dumps(result, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
