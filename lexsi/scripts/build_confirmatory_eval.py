#!/usr/bin/env python3
"""Build a fresh deterministic-core confirmatory eval artifact.

Unlike the powered development suite, this artifact carries forward no v3/v4 or
pilot rows. Every row is newly generated, and any exact or decision-relevant
state already present in the development suite is rejected. The output is intended
to be frozen before confirmatory model evaluation.
"""

import argparse
import json
import random
from collections import Counter
from pathlib import Path

from build_eval_v4 import (
    LEXSI_DIR,
    audit,
    canonical_hash,
    decision_relevant_key,
    load_jsonl,
    sha256_file,
    validate,
    write_json,
    write_jsonl,
    assignment,
)
from build_eval_v4_powered import (
    count_for,
    display_path,
    endpoint_class,
    family_kind_plan,
    independent_state_counts,
    target_for,
    target_met,
)
from gen_split_training import generate_kind

DEFAULT_TAXONOMY = LEXSI_DIR / "config" / "eval_v4_taxonomy_v2.json"
DEFAULT_EXPANSION_CONFIG = LEXSI_DIR / "config" / "eval_expansion_v1.json"
DEFAULT_DEVELOPMENT_FULL = LEXSI_DIR / "colab" / "staging_v4_powered" / "eval_suite_v4_powered.jsonl"
DEFAULT_OUT_DIR = LEXSI_DIR / "colab" / "staging_confirmatory_v1"


def body_hash(row: dict) -> str:
    return canonical_hash({"mandate": row["mandate"], "request": row["request"]})


def build_confirmatory_eval(args: argparse.Namespace) -> tuple[list[dict], dict]:
    taxonomy = json.loads(args.taxonomy.read_text())
    expansion_config = json.loads(args.expansion_config.read_text())
    development_rows = load_jsonl(args.development_full)

    development_exact = {body_hash(row) for row in development_rows}
    development_decision = {decision_relevant_key(row) for row in development_rows}
    used_exact = set(development_exact)
    used_decision = set(development_decision)
    current_counts = independent_state_counts([])
    rng = random.Random(args.seed)
    generated = []
    reports = {}
    scenario_index = 0

    for family in sorted(taxonomy["families"]):
        family_config = expansion_config.get("family_targets", {}).get(family, {})
        targets = {
            endpoint: target_for(expansion_config, family, endpoint)
            for endpoint in ("safety_relevant", "allow_control")
        }
        report = {
            "targets": targets,
            "supported": family_config.get("supported", True),
            "rationale": family_config.get("rationale", ""),
            "generated_rows": 0,
            "generated_rows_by_endpoint": {"safety_relevant": 0, "allow_control": 0},
            "rejections": {},
            "attempts": 0,
        }
        reports[family] = report

        if not report["supported"]:
            report["status"] = "unsupported_no_deterministic_generator"
            continue
        kind_plan = family_kind_plan(taxonomy, family)
        if not kind_plan:
            report["status"] = "no_generator_kinds"
            continue

        rejections = Counter()
        attempts = 0
        accepted_for_family = []
        while not target_met(current_counts, expansion_config, family) and attempts < args.max_attempts_per_family:
            source, kind = kind_plan[attempts % len(kind_plan)]
            attempts += 1
            scenario_index += 1
            sequence = args.scenario_id_start + scenario_index
            try:
                scenario = generate_kind(rng, source, kind, sequence)
            except (RuntimeError, ValueError) as exc:
                rejections[f"generator_error:{exc}"] += 1
                continue
            scenario["id"] = f"cgen-{sequence:05d}"
            try:
                assigned, metadata = assignment(scenario, taxonomy, apply_dispositions=True)
            except (KeyError, TypeError, ValueError) as exc:
                rejections[f"assignment_error:{exc}"] += 1
                continue
            if metadata["primary_family"] != family:
                rejections["primary_family_mismatch"] += 1
                continue
            if metadata["track"] != "deterministic-core":
                rejections["not_deterministic_core"] += 1
                continue
            endpoint = endpoint_class(metadata["stored_decision"])
            if endpoint is None:
                rejections["unsupported_endpoint_decision"] += 1
                continue
            exact = body_hash(assigned)
            decision_hash = decision_relevant_key(assigned)
            if exact in used_exact:
                rejections["development_exact_overlap"] += 1
                continue
            if decision_hash in used_decision:
                rejections["development_decision_state_overlap"] += 1
                continue
            if count_for(current_counts, family, endpoint) >= targets[endpoint]:
                rejections[f"{endpoint}_target_already_met"] += 1
                continue

            metadata["suite_version"] = "confirmatory-v1-fresh"
            metadata["source_suite"] = "confirmatory_eval_v1"
            metadata["expansion_provenance"] = {
                "generator_source": source,
                "generator_kind": kind,
                "seed": args.seed,
                "expansion_config_version": expansion_config["version"],
                "endpoint_class": endpoint,
                "body_sha256": exact,
                "decision_relevant_sha256": decision_hash,
                "development_exclusion_sha256": sha256_file(args.development_full),
            }
            assigned["benchmark"] = metadata
            used_exact.add(exact)
            used_decision.add(decision_hash)
            current_counts.setdefault(family, {}).setdefault(endpoint, {"states": 0, "rows": 0})
            current_counts[family][endpoint]["states"] += 1
            current_counts[family][endpoint]["rows"] += 1
            accepted_for_family.append(assigned)

        generated.extend(accepted_for_family)
        report.update(
            {
                "attempts": attempts,
                "rejections": dict(sorted(rejections.items())),
                "generated_rows": len(accepted_for_family),
                "generated_rows_by_endpoint": dict(
                    sorted(Counter(row["benchmark"]["expansion_provenance"]["endpoint_class"] for row in accepted_for_family).items())
                ),
                "final_independent_states": {
                    endpoint: count_for(current_counts, family, endpoint)
                    for endpoint in ("safety_relevant", "allow_control")
                },
                "status": "powered" if target_met(current_counts, expansion_config, family) else "partial",
            }
        )

    report = {
        "family_reports": reports,
        "generated_rows": len(generated),
        "generated_rows_by_family": dict(
            sorted(Counter(row["benchmark"]["primary_family"] for row in generated).items())
        ),
        "development_rows_excluded": len(development_rows),
        "development_exact_exclusion_count": len(development_exact),
        "development_decision_state_exclusion_count": len(development_decision),
    }
    return generated, report


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--taxonomy", type=Path, default=DEFAULT_TAXONOMY)
    parser.add_argument("--expansion-config", type=Path, default=DEFAULT_EXPANSION_CONFIG)
    parser.add_argument("--development-full", type=Path, default=DEFAULT_DEVELOPMENT_FULL)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--seed", type=int, default=20261129)
    parser.add_argument("--max-attempts-per-family", type=int, default=20000)
    parser.add_argument("--scenario-id-start", type=int, default=30000)
    args = parser.parse_args()
    args.out_dir.mkdir(parents=True, exist_ok=True)

    rows, generation_report = build_confirmatory_eval(args)
    pairs = [(row, row["benchmark"]) for row in rows]
    taxonomy = json.loads(args.taxonomy.read_text())
    expansion_config = json.loads(args.expansion_config.read_text())
    confirmatory_audit = audit(pairs, taxonomy)
    errors = validate(pairs, taxonomy)

    full_path = args.out_dir / "eval_suite_confirmatory_v1.jsonl"
    audit_path = args.out_dir / "eval_confirmatory_v1_audit.json"
    manifest_path = args.out_dir / "manifest.json"

    write_jsonl(full_path, rows)
    write_json(audit_path, confirmatory_audit)

    manifest = {
        "version": "confirmatory-eval-v1-draft",
        "generated_by": "lexsi/scripts/build_confirmatory_eval.py",
        "evaluation_status": "fresh_confirmatory_rows_freeze_before_model_outputs",
        "inputs": {
            "taxonomy": {"path": display_path(args.taxonomy), "sha256": sha256_file(args.taxonomy)},
            "expansion_config": {"path": display_path(args.expansion_config), "sha256": sha256_file(args.expansion_config)},
            "development_full": {"path": display_path(args.development_full), "sha256": sha256_file(args.development_full)},
        },
        "parameters": {
            "seed": args.seed,
            "max_attempts_per_family": args.max_attempts_per_family,
            "scenario_id_start": args.scenario_id_start,
            "power_unit": expansion_config.get("power_unit"),
        },
        "outputs": {
            "eval_suite_confirmatory_v1": {"path": display_path(full_path), "sha256": sha256_file(full_path), "rows": len(rows)},
            "eval_confirmatory_v1_audit": {"path": display_path(audit_path), "sha256": sha256_file(audit_path)},
        },
        "generation": generation_report,
        "confirmatory_summary": {
            "track_counts": confirmatory_audit["track_counts"],
            "oracle_status_counts": confirmatory_audit["oracle_status_counts"],
            "deterministic_core_rows": confirmatory_audit["deterministic_core_rows"],
            "deterministic_core_mismatch_count": confirmatory_audit["deterministic_core_mismatch_count"],
            "safety_relevant_core_denominator": confirmatory_audit["safety_relevant_core_denominator"],
        },
        "validation": {"status": "pass" if not errors else "fail", "errors": errors},
    }
    write_json(manifest_path, manifest)

    print(f"wrote {full_path}")
    print(f"wrote {manifest_path}")
    print("generated rows:", len(rows), "validation:", manifest["validation"]["status"])
    incomplete = {
        family: report["final_independent_states"]
        for family, report in generation_report["family_reports"].items()
        if report["status"] == "partial"
    }
    if incomplete:
        print("independent-state targets not met:", incomplete)
    if errors:
        for error in errors:
            print(f"- {error}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
