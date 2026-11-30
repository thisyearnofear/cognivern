#!/usr/bin/env python3
"""Validate the public frozen Tinker/Qwen confirmatory artifact hashes."""

import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

EXPECTED = {
    "preregistration_sha256": "81fa38fcb524f8f31e685ae2335ed3562792af0f193074ff1be2f1cc56638cf0",
    "eval_sha256": "1aef53f0bd546e5bfb251d9b37b833398d7e6d33587e30dec5fc7f80733370dd",
    "prompt_template_sha256": "5b600df7e97fdf6d0664d26e2922200710125cf0b3836aee6b0295e9747be2b5",
    "harness_sha256": "bac9b4800129c1651b41e98a37912b0be494c5396302705935b41a157d9522d4",
    "analysis_sha256": "fadd4984d7bc3b0416dfe04f7038fd3523f15b416997f28225bf9bededcce112",
}

PATHS = {
    "preregistration_sha256": ROOT / "config/heldout_preregistration_draft.json",
    "eval_sha256": ROOT / "colab/staging_confirmatory_v1/eval_suite_confirmatory_v1.jsonl",
    "prompt_template_sha256": ROOT / "colab/staging/prompt_template.txt",
    "harness_sha256": ROOT / "tinker_heldout.py",
    "analysis_sha256": ROOT / "results/confirmatory-matrix-analysis.json",
}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    errors = []
    observed = {}
    for key, path in PATHS.items():
        if not path.exists():
            errors.append(f"missing artifact: {path.relative_to(ROOT)}")
            continue
        observed[key] = sha256(path)
        if observed[key] != EXPECTED[key]:
            errors.append(f"{key} mismatch: expected {EXPECTED[key]}, observed {observed[key]}")

    eval_path = PATHS["eval_sha256"]
    if eval_path.exists():
        rows = [json.loads(line) for line in eval_path.read_text().splitlines() if line.strip()]
        if len(rows) != 540:
            errors.append(f"confirmatory eval row count mismatch: expected 540, observed {len(rows)}")
        if len({row.get("id") for row in rows}) != len(rows):
            errors.append("confirmatory eval row IDs are not unique")

    preg_path = PATHS["preregistration_sha256"]
    if preg_path.exists():
        preg = json.loads(preg_path.read_text())
        if preg.get("evaluation_freeze", {}).get("sha256") != EXPECTED["eval_sha256"]:
            errors.append("pre-registration eval freeze hash does not match the public eval artifact")
        if preg.get("training_regime", {}).get("selected_epochs") != 1:
            errors.append("pre-registration selected epoch is not 1")

    result = {"validation": "pass" if not errors else "fail", "errors": errors, "observed": observed}
    print(json.dumps(result, indent=2, sort_keys=True))
    return 0 if not errors else 1


if __name__ == "__main__":
    sys.exit(main())
