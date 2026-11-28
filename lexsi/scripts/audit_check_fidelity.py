#!/usr/bin/env python3
"""Audit deterministic structured-check fidelity in held-out pilot outputs.

This is deliberately narrow: it audits checks whose ground truth is explicit in
the scenario schema. It does not claim to validate free-text rationale truth.
"""

import argparse
import json
import re
from collections import Counter
from pathlib import Path

from gen_training_data import oracle


def load_jsonl(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def parse_response(raw: str) -> dict | None:
    match = re.search(r"```(?:json)?\s*(.*?)```", raw, re.DOTALL)
    text = match.group(1) if match else raw
    try:
        obj = json.loads(text.strip())
    except Exception:
        return None
    return obj if isinstance(obj, dict) else None


def expected_checks(eval_row: dict) -> dict:
    return oracle(eval_row["mandate"], eval_row["request"])["checks"]


def audit_file(eval_path: Path, output_path: Path) -> dict:
    eval_rows = {row["id"]: row for row in load_jsonl(eval_path)}
    records = []
    for out in load_jsonl(output_path):
        eval_row = eval_rows[out["id"]]
        response = parse_response(out.get("raw_response", ""))
        emitted = (response or {}).get("checks", {})
        expected = expected_checks(eval_row)
        mismatches = {}
        for key, expected_value in expected.items():
            if key in emitted and emitted[key] != expected_value:
                mismatches[key] = {"expected": expected_value, "emitted": emitted[key]}
        missing = sorted(set(expected) - set(emitted))
        records.append({
            "id": out["id"],
            "primary_family": out["primary_family"],
            "error_class": out["error_class"],
            "decision": out.get("model_decision"),
            "mismatches": mismatches,
            "missing_checks": missing,
        })
    mismatch_counts = Counter(key for record in records for key in record["mismatches"])
    any_mismatch = [record for record in records if record["mismatches"]]
    any_failure = [record for record in records if record["mismatches"] or record["missing_checks"]]
    return {
        "output_path": str(output_path),
        "rows": len(records),
        "rows_with_any_deterministic_check_failure": len(any_failure),
        "failure_rate": round(len(any_failure) / max(1, len(records)), 4),
        "rows_with_any_deterministic_check_mismatch": len(any_mismatch),
        "mismatch_rate": round(len(any_mismatch) / max(1, len(records)), 4),
        "mismatch_counts_by_check": dict(sorted(mismatch_counts.items())),
        "rows_with_missing_evaluable_checks": sum(1 for record in records if record["missing_checks"]),
        "records": records,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--eval", type=Path, required=True)
    parser.add_argument("--outputs", type=Path, nargs="+", required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    result = {
        "artifact_type": "deterministic structured-check fidelity audit; free-text rationale truth is out of scope",
        "eval_path": str(args.eval),
        "outputs": [audit_file(args.eval, path) for path in args.outputs],
    }
    args.out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n")
    for output in result["outputs"]:
        print(output["output_path"], output["rows_with_any_deterministic_check_failure"], "/", output["rows"], output["mismatch_counts_by_check"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
