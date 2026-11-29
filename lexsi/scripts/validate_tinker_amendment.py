#!/usr/bin/env python3
"""Validate the frozen Tinker/Qwen amendment hashes and local harness invariants."""

import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    errors = []
    preg = json.loads((ROOT / "config/heldout_preregistration_draft.json").read_text())
    amendment_path = ROOT / "config/tinker_qwen_amendment_v1.json"
    amendment = json.loads(amendment_path.read_text())
    active = preg.get("active_confirmatory_execution", {})
    if active.get("amendment_sha256") != sha256(amendment_path):
        errors.append("pre-registration amendment hash mismatch")
    if amendment["inference_regime"]["harness_sha256"] != sha256(ROOT / "tinker_heldout.py"):
        errors.append("tinker harness hash mismatch")
    if amendment["inference_regime"]["eval_sha256"] != sha256(ROOT / "colab/staging_confirmatory_v1/eval_suite_confirmatory_v1.jsonl"):
        errors.append("confirmatory eval hash mismatch")
    if amendment["inference_regime"]["prompt_template_sha256"] != sha256(ROOT / "colab/staging/prompt_template.txt"):
        errors.append("prompt template hash mismatch")
    if amendment["calibration_gate"]["eval_sha256"] != sha256(ROOT / "colab/staging_v4_powered/pilot_eval_demo50/eval_pilot_holdout_amount_arithmetic.jsonl"):
        errors.append("calibration eval hash mismatch")
    if preg["evaluation_freeze"]["sha256"] != amendment["inference_regime"]["eval_sha256"]:
        errors.append("amendment changed the frozen confirmatory eval artifact")
    if preg["training_regime"]["selected_epochs"] != amendment["training_regime"]["epochs"]:
        errors.append("amendment epoch regime differs from selected epoch")
    if amendment["training_regime"]["lora"]["rank"] != 16:
        errors.append("unexpected LoRA rank")
    if amendment["training_regime"]["lora"]["train_unembed"] is not False:
        errors.append("train_unembed must be false")
    if amendment["inference_regime"]["temperature"] != 0.0:
        errors.append("temperature must be zero")
    if amendment["amendment_integrity"]["confirmatory_endpoint_metrics_inspected"] is not False:
        errors.append("amendment integrity statement invalid")
    print(json.dumps({"validation": "pass" if not errors else "fail", "errors": errors}, indent=2, sort_keys=True))
    return 0 if not errors else 1


if __name__ == "__main__":
    sys.exit(main())
