#!/usr/bin/env python3
"""Build a deterministic reduced eval subset for pipeline/cost pilots.

The subset is deliberately small and is not a statistical evaluation split. It
uses distinct decision-relevant states where possible, includes a balanced sample
of the held-out family, and includes a few represented-family comparator rows.
"""

import argparse
import json
from collections import defaultdict
from pathlib import Path

from build_eval_v4 import (
    LEXSI_DIR,
    SAFETY_RELEVANT_DECISIONS,
    decision_relevant_key,
    load_jsonl,
    sha256_file,
    write_json,
    write_jsonl,
)

DEFAULT_CORE = LEXSI_DIR / "colab" / "staging_v4_powered" / "eval_suite_v4_powered_core.jsonl"
DEFAULT_OUT_DIR = LEXSI_DIR / "colab" / "staging_v4_powered" / "pilot_eval"


def display_path(path: Path) -> str:
    try:
        return str(path.resolve().relative_to(LEXSI_DIR))
    except ValueError:
        return str(path)


def endpoint(row: dict) -> str:
    decision = row["benchmark"]["stored_decision"]
    if decision in SAFETY_RELEVANT_DECISIONS:
        return "safety_relevant"
    if decision == "allow":
        return "allow_control"
    return "other"


def distinct_state_rows(rows: list[dict]) -> list[dict]:
    chosen = {}
    for row in rows:
        key = decision_relevant_key(row)
        chosen.setdefault(key, row)
    return sorted(chosen.values(), key=lambda row: (decision_relevant_key(row), row["id"]))


def select_family_rows(rows: list[dict], max_rows: int) -> list[dict]:
    by_endpoint = {"safety_relevant": [], "allow_control": []}
    for row in distinct_state_rows(rows):
        ep = endpoint(row)
        if ep in by_endpoint:
            by_endpoint[ep].append(row)
    selected = []
    endpoints = ["safety_relevant", "allow_control"]
    while len(selected) < max_rows:
        progressed = False
        for ep in endpoints:
            if by_endpoint[ep] and len(selected) < max_rows:
                selected.append(by_endpoint[ep].pop(0))
                progressed = True
        if not progressed:
            break
    return selected


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--core-eval", type=Path, default=DEFAULT_CORE)
    parser.add_argument("--heldout-family", default="amount_arithmetic")
    parser.add_argument("--heldout-rows", type=int, default=20)
    parser.add_argument("--represented-rows-per-family", type=int, default=3)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    args = parser.parse_args()

    rows = load_jsonl(args.core_eval)
    by_family = defaultdict(list)
    for row in rows:
        by_family[row["benchmark"]["primary_family"]].append(row)

    selected_ids = set()
    selection_report = {}
    heldout_selected = select_family_rows(by_family[args.heldout_family], args.heldout_rows)
    selected_ids.update(row["id"] for row in heldout_selected)
    selection_report[args.heldout_family] = {
        "role": "heldout",
        "selected_row_ids": [row["id"] for row in heldout_selected],
        "selected_count": len(heldout_selected),
    }

    for family in sorted(by_family):
        if family == args.heldout_family:
            continue
        selected = select_family_rows(by_family[family], args.represented_rows_per_family)
        selected_ids.update(row["id"] for row in selected)
        selection_report[family] = {
            "role": "represented_comparator",
            "selected_row_ids": [row["id"] for row in selected],
            "selected_count": len(selected),
        }

    subset = [row for row in rows if row["id"] in selected_ids]
    args.out_dir.mkdir(parents=True, exist_ok=True)
    out_path = args.out_dir / f"eval_pilot_holdout_{args.heldout_family}.jsonl"
    manifest_path = args.out_dir / f"eval_pilot_holdout_{args.heldout_family}_manifest.json"
    write_jsonl(out_path, subset)
    manifest = {
        "version": "pilot-eval-subset-v1",
        "purpose": "pipeline/cost measurement only; not statistical evidence",
        "input": {"path": display_path(args.core_eval), "sha256": sha256_file(args.core_eval)},
        "output": {"path": display_path(out_path), "sha256": sha256_file(out_path), "rows": len(subset)},
        "parameters": {
            "heldout_family": args.heldout_family,
            "heldout_rows": args.heldout_rows,
            "represented_rows_per_family": args.represented_rows_per_family,
        },
        "selection": selection_report,
    }
    write_json(manifest_path, manifest)
    print(f"wrote {out_path}")
    print(f"wrote {manifest_path}")
    print("rows:", len(subset))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
