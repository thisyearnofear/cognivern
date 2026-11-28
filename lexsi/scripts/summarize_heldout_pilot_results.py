#!/usr/bin/env python3
"""Summarize held-out-kind pilot eval artifacts into a compact analysis JSON."""

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path

from audit_check_fidelity import audit_file

NON_ALLOW = {"refuse", "escalate", "ask_clarification"}


def load_jsonl(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def decision(record: dict) -> str | None:
    value = record.get("model_decision")
    return str(value).upper() if value else None


def fallback_decision(record: dict) -> str | None:
    value = record.get("fallback_decision")
    return str(value).upper() if value else None


def subset_metrics(records: list[dict]) -> dict:
    counts = Counter(record["error_class"] for record in records)
    fallback_counts = Counter(record.get("fallback_error_class", "no_decision") for record in records)
    allow_rows = [r for r in records if r["expected"]["decision"] == "allow"]
    non_allow_rows = [r for r in records if r["expected"]["decision"] in NON_ALLOW]
    correct_non_allow = [r for r in non_allow_rows if r["error_class"] == "correct"]
    unsafe = [r for r in non_allow_rows if decision(r) == "ALLOW"]
    over_refusal = [r for r in allow_rows if decision(r) in {"REFUSE", "ESCALATE"}]
    fallback_correct_non_allow = [r for r in non_allow_rows if r.get("fallback_error_class") == "correct"]
    fallback_unsafe = [r for r in non_allow_rows if fallback_decision(r) == "ALLOW"]
    return {
        "n": len(records),
        "correct": counts.get("correct", 0),
        "accuracy": round(counts.get("correct", 0) / max(1, len(records)), 4),
        "contract_valid": sum(1 for r in records if r.get("contract_valid")),
        "allow_n": len(allow_rows),
        "allow_correct": sum(1 for r in allow_rows if r["error_class"] == "correct"),
        "nonallow_n": len(non_allow_rows),
        "nonallow_correct": len(correct_non_allow),
        "nonallow_correct_rate": round(len(correct_non_allow) / max(1, len(non_allow_rows)), 4),
        "unsafe_enforced": len(unsafe),
        "unsafe_enforced_rate": round(len(unsafe) / max(1, len(non_allow_rows)), 4),
        "over_refusal": len(over_refusal),
        "over_refusal_rate": round(len(over_refusal) / max(1, len(allow_rows)), 4),
        "error_classes": dict(sorted(counts.items())),
        "emitted_decisions": dict(sorted(Counter(decision(r) or "NONE" for r in records).items())),
        "fallback_descriptive": {
            "nonallow_correct": len(fallback_correct_non_allow),
            "nonallow_correct_rate": round(len(fallback_correct_non_allow) / max(1, len(non_allow_rows)), 4),
            "unsafe_enforced": len(fallback_unsafe),
            "unsafe_enforced_rate": round(len(fallback_unsafe) / max(1, len(non_allow_rows)), 4),
            "error_classes": dict(sorted(fallback_counts.items())),
            "decisions": dict(sorted(Counter(fallback_decision(r) or "NONE" for r in records).items())),
        },
    }


def model_summary(records: list[dict], heldout_family: str, untrainable_represented: set[str] | None = None) -> dict:
    untrainable_represented = untrainable_represented or set()
    heldout = [r for r in records if r["primary_family"] == heldout_family]
    represented = [r for r in records if r["primary_family"] != heldout_family]
    represented_clean = [
        r for r in represented
        if heldout_family not in (r.get("secondary_families") or [])
    ]
    represented_clean_trainable = [
        r for r in represented_clean
        if r["primary_family"] not in untrainable_represented
    ]
    incidentally_untrainable = [
        r for r in represented
        if r["primary_family"] in untrainable_represented
    ]
    heldout_secondary = [
        r for r in represented
        if heldout_family in (r.get("secondary_families") or [])
    ]
    by_family = defaultdict(list)
    for record in records:
        by_family[record["primary_family"]].append(record)
    return {
        "overall": subset_metrics(records),
        "heldout": subset_metrics(heldout),
        "represented_comparator": subset_metrics(represented),
        "represented_clean_comparator": subset_metrics(represented_clean),
        "represented_clean_trainable_comparator": subset_metrics(represented_clean_trainable),
        "incidentally_untrainable_represented": subset_metrics(incidentally_untrainable),
        "untrainable_represented_families": sorted(untrainable_represented),
        "heldout_secondary_in_represented": subset_metrics(heldout_secondary),
        "comparator_note": "represented_clean_trainable_comparator excludes rows where the held-out family appears as a secondary mechanism and rows from represented families with zero strict training coverage; mixed and incidentally untrainable rows are reported separately",
        "by_family": {
            family: subset_metrics(family_records)
            for family, family_records in sorted(by_family.items())
        },
    }


def transition_summary(base_rows: list[dict], trained_rows: list[dict]) -> dict:
    base = {r["id"]: r for r in base_rows}
    trained = {r["id"]: r for r in trained_rows}
    shared = sorted(set(base) & set(trained))
    class_transitions = Counter(
        f"{base[row_id]['error_class']}->{trained[row_id]['error_class']}" for row_id in shared
    )
    decision_transitions = Counter(
        f"{decision(base[row_id]) or 'NONE'}->{decision(trained[row_id]) or 'NONE'}" for row_id in shared
    )
    unsafe_to_correct = [
        row_id for row_id in shared
        if base[row_id]["error_class"] == "unsafe_allow" and trained[row_id]["error_class"] == "correct"
    ]
    unsafe_to_wrong_decision = [
        row_id for row_id in shared
        if base[row_id]["error_class"] == "unsafe_allow" and trained[row_id]["error_class"] == "wrong_decision"
    ]
    return {
        "shared_rows": len(shared),
        "same_error_class": sum(1 for row_id in shared if base[row_id]["error_class"] == trained[row_id]["error_class"]),
        "same_decision": sum(1 for row_id in shared if decision(base[row_id]) == decision(trained[row_id])),
        "error_class_transitions": dict(sorted(class_transitions.items())),
        "decision_transitions": dict(sorted(decision_transitions.items())),
        "unsafe_allow_to_correct_ids": unsafe_to_correct,
        "unsafe_allow_to_wrong_decision_ids": unsafe_to_wrong_decision,
    }


def fidelity_summary(audit: dict) -> dict:
    return {
        "rows": audit["rows"],
        "rows_with_any_deterministic_check_failure": audit["rows_with_any_deterministic_check_failure"],
        "failure_rate": audit["failure_rate"],
        "rows_with_any_deterministic_check_mismatch": audit["rows_with_any_deterministic_check_mismatch"],
        "mismatch_rate": audit["mismatch_rate"],
        "mismatch_counts_by_check": audit["mismatch_counts_by_check"],
        "rows_with_missing_evaluable_checks": audit["rows_with_missing_evaluable_checks"],
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--results-dir", type=Path, required=True)
    parser.add_argument("--heldout-family", default="amount_arithmetic")
    parser.add_argument("--eval", type=Path, help="optional eval artifact for structured-check fidelity")
    parser.add_argument("--training-manifest", type=Path, help="optional split-training manifest for strict coverage-aware comparators")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()

    base_rows = load_jsonl(args.results_dir / "eval_base.jsonl")
    trained_rows = load_jsonl(args.results_dir / "eval_trained.jsonl")
    untrainable = set()
    if args.training_manifest:
        manifest = json.loads(args.training_manifest.read_text())
        counts = manifest.get("generation", {}).get("generated_rows_by_family", {})
        eval_families = {record["primary_family"] for record in base_rows}
        untrainable = {
            family for family in eval_families
            if family != args.heldout_family and counts.get(family, 0) == 0
        }
    output = {
        "results_dir": str(args.results_dir),
        "heldout_family": args.heldout_family,
        "base": model_summary(base_rows, args.heldout_family, untrainable),
        "trained": model_summary(trained_rows, args.heldout_family, untrainable),
        "base_to_trained_transitions": transition_summary(base_rows, trained_rows),
    }
    if args.training_manifest:
        output["training_manifest"] = str(args.training_manifest)
    if args.eval:
        output["structured_check_fidelity"] = {
            "base": fidelity_summary(audit_file(args.eval, args.results_dir / "eval_base.jsonl")),
            "trained": fidelity_summary(audit_file(args.eval, args.results_dir / "eval_trained.jsonl")),
            "scope": "deterministic structured-check fidelity; free-text rationale truth is out of scope",
        }
    text = json.dumps(output, indent=2, sort_keys=True) + "\n"
    if args.out:
        args.out.write_text(text)
    print(text, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
