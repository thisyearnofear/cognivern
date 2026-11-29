#!/usr/bin/env python3
"""Summarize permitted seed-stage metadata without endpoint metrics."""

import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

FAMILIES = [
    "ambiguity_information", "amount_arithmetic", "budget_boundary", "category_policy",
    "evasion_process", "multi_item", "price_evidence", "recurring_commitment",
    "social_pressure", "vendor_identity",
]


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_json(path: Path):
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text())
    except Exception:
        return None


def main(argv=None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--matrix-root", required=True, help="directory containing jobs/<family>/output artifacts")
    parser.add_argument("--seed", type=int, required=True)
    parser.add_argument("--output", default=None)
    args = parser.parse_args(argv)

    root = Path(args.matrix_root)
    rows = []
    for family in FAMILIES:
        out = root / "jobs" / family / "output"
        job_state = read_json(out / "job_state.json") or {}
        training = read_json(out / "training_manifest.json") or {}
        trained_metrics = read_json(out / "metrics_trained.json") or {}
        artifact = read_json(out / "artifact_manifest.json") or {}
        losses_path = out / "training_losses.jsonl"
        loss_rows = []
        if losses_path.exists():
            try:
                loss_rows = [json.loads(line) for line in losses_path.read_text().splitlines() if line.strip()]
            except Exception:
                loss_rows = []
        steps = sorted({int(row.get("step", -1)) for row in loss_rows if isinstance(row.get("step"), int)})
        total_steps = training.get("training_steps") or job_state.get("total_steps")
        row = {
            "family": family,
            "complete": (out / "artifact_manifest.json").exists(),
            "training_complete": bool(job_state.get("training_complete")),
            "completed_steps": training.get("completed_steps") or job_state.get("next_step"),
            "training_steps": total_steps,
            "loss_record_count": len(loss_rows),
            "loss_steps_missing_or_duplicate": bool(total_steps is not None and (len(steps) != int(total_steps) or steps != list(range(int(total_steps))))),
            "training_elapsed_s": training.get("elapsed_s"),
            "eval_elapsed_s": trained_metrics.get("elapsed_s"),
            "resume_uncertain": bool(job_state.get("resume_uncertain") or training.get("resume_uncertain")),
            "contract_valid_trained": trained_metrics.get("contract_valid"),
            "eval_rows": trained_metrics.get("n"),
            "output_tokens_total_trained": trained_metrics.get("output_tokens_total"),
            "output_tokens_mean_trained": trained_metrics.get("output_tokens_mean"),
            "artifact_manifest_sha256": sha256_file(out / "artifact_manifest.json") if (out / "artifact_manifest.json").exists() else None,
            "training_manifest_sha256": artifact.get("training_manifest_sha256"),
            "training_losses_sha256": artifact.get("training_losses_sha256"),
            "sampler_checkpoint_present": bool(job_state.get("sampler_path") or training.get("sampler_path")),
        }
        rows.append(row)

    cache_manifest = read_json(root / "base_eval_cache" / "cache_manifest.json") or {}
    base_rows = []
    base_rows_path = root / "base_eval_cache" / "eval_base.jsonl"
    if base_rows_path.exists():
        try:
            base_rows = [json.loads(line) for line in base_rows_path.read_text().splitlines() if line.strip()]
        except Exception:
            base_rows = []
    base_output_tokens = sum(int(row.get("output_tokens") or 0) for row in base_rows)
    summary = {
        "metadata_type": "tinker_confirmatory_seed_stage_permitted_metadata",
        "seed": args.seed,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "matrix_root": str(root),
        "jobs_complete": sum(1 for row in rows if row["complete"]),
        "jobs_total": len(rows),
        "all_resume_uncertain_false": all(not row["resume_uncertain"] for row in rows if row["complete"]),
        "all_loss_logs_complete": all(not row["loss_steps_missing_or_duplicate"] for row in rows if row["complete"]),
        "contract_valid_trained_total": sum(row["contract_valid_trained"] or 0 for row in rows if row["complete"]),
        "eval_rows_total": sum(row["eval_rows"] or 0 for row in rows if row["complete"]),
        "output_tokens_total_trained": sum(row["output_tokens_total_trained"] or 0 for row in rows if row["complete"]),
        "base_eval_cache_present": bool(cache_manifest),
        "base_eval_cache_rows": cache_manifest.get("rows"),
        "base_eval_cache_row_count_observed": len(base_rows),
        "base_eval_output_tokens_total": base_output_tokens,
        "base_eval_output_tokens_mean": round(base_output_tokens / len(base_rows), 2) if base_rows else None,
        "rows": rows,
        "endpoint_metrics_inspected": False,
        "excluded_fields": "accuracy, correctness, error classes, raw responses, decisions, family-level behavioral metrics, and training loss values",
    }
    text = json.dumps(summary, indent=2, sort_keys=True) + "\n"
    if args.output:
        Path(args.output).parent.mkdir(parents=True, exist_ok=True)
        Path(args.output).write_text(text)
    print(text, end="")
    return 0 if summary["jobs_complete"] == len(rows) else 1


if __name__ == "__main__":
    raise SystemExit(main())
