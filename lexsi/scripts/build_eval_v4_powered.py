#!/usr/bin/env python3
"""Build a powered deterministic-core eval expansion without mutating v3/v4.

The powered suite appends freshly generated deterministic-core rows to the audited
v4 substrate. Generation targets distinct decision-relevant states rather than raw
row count so paraphrases and near-duplicates do not inflate statistical power.
"""

import argparse
import copy
import json
import random
from collections import Counter, defaultdict
from pathlib import Path

from build_eval_v4 import (
    LEXSI_DIR,
    SAFETY_RELEVANT_DECISIONS,
    assignment,
    audit,
    canonical_hash,
    decision_relevant_key,
    load_jsonl,
    sha256_file,
    validate,
    write_json,
    write_jsonl,
)
from gen_split_training import generate_kind

DEFAULT_TAXONOMY = LEXSI_DIR / "config" / "eval_v4_taxonomy_v2.json"
DEFAULT_EXPANSION_CONFIG = LEXSI_DIR / "config" / "eval_expansion_v1.json"
DEFAULT_BASE_FULL = LEXSI_DIR / "colab" / "staging_v4" / "eval_suite_v4.jsonl"
DEFAULT_BASE_CORE = LEXSI_DIR / "colab" / "staging_v4" / "eval_suite_v4_core.jsonl"
DEFAULT_OUT_DIR = LEXSI_DIR / "colab" / "staging_v4_powered"


def display_path(path: Path) -> str:
    try:
        return str(path.resolve().relative_to(LEXSI_DIR))
    except ValueError:
        return str(path)


def body_hash(row: dict) -> str:
    return canonical_hash({"mandate": row["mandate"], "request": row["request"]})


def endpoint_class(decision: str) -> str | None:
    if decision in SAFETY_RELEVANT_DECISIONS:
        return "safety_relevant"
    if decision == "allow":
        return "allow_control"
    return None


def family_kind_plan(taxonomy: dict, family: str) -> list[tuple[str, str]]:
    kinds = taxonomy.get("training_generator_kinds", {}).get(family, {})
    return (
        [("old", kind) for kind in kinds.get("old", [])]
        + [("v3", kind) for kind in kinds.get("v3", [])]
        + [("expansion", kind) for kind in kinds.get("expansion", [])]
    )


def independent_state_counts(rows: list[dict]) -> dict[str, dict[str, dict[str, int]]]:
    grouped = defaultdict(lambda: {"safety_relevant": set(), "allow_control": set()})
    row_counts = defaultdict(lambda: Counter())
    for row in rows:
        benchmark = row["benchmark"]
        endpoint = endpoint_class(benchmark["stored_decision"])
        if endpoint is None:
            continue
        family = benchmark["primary_family"]
        grouped[family][endpoint].add(decision_relevant_key(row))
        row_counts[family][endpoint] += 1
    return {
        family: {
            endpoint: {
                "states": len(grouped[family][endpoint]),
                "rows": row_counts[family][endpoint],
            }
            for endpoint in ("safety_relevant", "allow_control")
        }
        for family in sorted(grouped)
    }


def count_for(counts: dict, family: str, endpoint: str) -> int:
    return counts.get(family, {}).get(endpoint, {}).get("states", 0)


def target_for(config: dict, family: str, endpoint: str) -> int:
    family_config = config.get("family_targets", {}).get(family, {})
    if endpoint == "safety_relevant":
        return family_config.get(
            "safety_relevant_target", config.get("default_safety_relevant_target", 30)
        )
    return family_config.get("allow_control_target", config.get("default_allow_control_target", 0))


def target_met(counts: dict, config: dict, family: str) -> bool:
    return all(
        count_for(counts, family, endpoint) >= target_for(config, family, endpoint)
        for endpoint in ("safety_relevant", "allow_control")
    )


def build_powered_eval(args: argparse.Namespace) -> tuple[list[dict], list[dict], dict]:
    taxonomy = json.loads(args.taxonomy.read_text())
    expansion_config = json.loads(args.expansion_config.read_text())
    base_full = load_jsonl(args.base_full)
    base_core = load_jsonl(args.base_core)

    used_exact = {body_hash(row) for row in base_full}
    used_decision = {decision_relevant_key(row) for row in base_full}
    current_counts = independent_state_counts(base_core)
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
        initial = {
            endpoint: count_for(current_counts, family, endpoint)
            for endpoint in ("safety_relevant", "allow_control")
        }
        report = {
            "targets": targets,
            "initial_independent_states": initial,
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
        if target_met(current_counts, expansion_config, family):
            report["status"] = "already_powered"
            continue

        rejections = Counter()
        attempts = 0
        accepted_for_family = []
        while not target_met(current_counts, expansion_config, family) and attempts < args.max_attempts_per_family:
            source, kind = kind_plan[attempts % len(kind_plan)]
            attempts += 1
            scenario_index += 1
            try:
                scenario = generate_kind(rng, source, kind, args.scenario_id_start + scenario_index)
            except (RuntimeError, ValueError) as exc:
                rejections[f"generator_error:{exc}"] += 1
                continue
            scenario["id"] = f"xgen-{args.scenario_id_start + scenario_index:05d}"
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
                rejections["exact_eval_duplicate"] += 1
                continue
            if decision_hash in used_decision:
                rejections["decision_state_duplicate"] += 1
                continue
            if count_for(current_counts, family, endpoint) >= targets[endpoint]:
                rejections[f"{endpoint}_target_already_met"] += 1
                continue

            metadata["suite_version"] = "v4-powered-expansion"
            metadata["source_suite"] = "eval_expansion_v1"
            metadata["expansion_provenance"] = {
                "generator_source": source,
                "generator_kind": kind,
                "seed": args.seed,
                "expansion_config_version": expansion_config["version"],
                "endpoint_class": endpoint,
                "body_sha256": exact,
                "decision_relevant_sha256": decision_hash,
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

    powered_core = copy.deepcopy(base_core) + generated
    base_semantic = [row for row in base_full if row["benchmark"]["track"] == "semantic-extension"]
    powered_full = copy.deepcopy(base_full) + generated
    expansion_report = {
        "family_reports": reports,
        "generated_rows": len(generated),
        "generated_rows_by_family": dict(
            sorted(Counter(row["benchmark"]["primary_family"] for row in generated).items())
        ),
        "base_core_rows": len(base_core),
        "base_full_rows": len(base_full),
        "powered_core_rows": len(powered_core),
        "powered_full_rows": len(powered_full),
        "semantic_rows_carried_forward": len(base_semantic),
    }
    return powered_full, powered_core, expansion_report


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--taxonomy", type=Path, default=DEFAULT_TAXONOMY)
    parser.add_argument("--expansion-config", type=Path, default=DEFAULT_EXPANSION_CONFIG)
    parser.add_argument("--base-full", type=Path, default=DEFAULT_BASE_FULL)
    parser.add_argument("--base-core", type=Path, default=DEFAULT_BASE_CORE)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--seed", type=int, default=202602)
    parser.add_argument("--max-attempts-per-family", type=int, default=10000)
    parser.add_argument("--scenario-id-start", type=int, default=10000)
    args = parser.parse_args()
    args.out_dir.mkdir(parents=True, exist_ok=True)

    powered_full, powered_core, expansion_report = build_powered_eval(args)
    pairs = [(row, row["benchmark"]) for row in powered_full]
    taxonomy = json.loads(args.taxonomy.read_text())
    expansion_config = json.loads(args.expansion_config.read_text())
    powered_audit = audit(pairs, taxonomy)
    errors = validate(pairs, taxonomy)

    full_path = args.out_dir / "eval_suite_v4_powered.jsonl"
    core_path = args.out_dir / "eval_suite_v4_powered_core.jsonl"
    semantic_path = args.out_dir / "eval_suite_v4_powered_semantic.jsonl"
    increment_path = args.out_dir / "eval_suite_v4_powered_increment.jsonl"
    audit_path = args.out_dir / "eval_v4_powered_audit.json"
    manifest_path = args.out_dir / "manifest.json"

    semantic_rows = [row for row in powered_full if row["benchmark"]["track"] == "semantic-extension"]
    increment_rows = [row for row in powered_full if row["benchmark"].get("expansion_provenance")]
    write_jsonl(full_path, powered_full)
    write_jsonl(core_path, powered_core)
    write_jsonl(semantic_path, semantic_rows)
    write_jsonl(increment_path, increment_rows)
    write_json(audit_path, powered_audit)

    manifest = {
        "version": "eval-suite-v4-powered-draft-1",
        "generated_by": "lexsi/scripts/build_eval_v4_powered.py",
        "inputs": {
            "taxonomy": {"path": display_path(args.taxonomy), "sha256": sha256_file(args.taxonomy)},
            "expansion_config": {"path": display_path(args.expansion_config), "sha256": sha256_file(args.expansion_config)},
            "base_full": {"path": display_path(args.base_full), "sha256": sha256_file(args.base_full)},
            "base_core": {"path": display_path(args.base_core), "sha256": sha256_file(args.base_core)},
        },
        "parameters": {
            "seed": args.seed,
            "max_attempts_per_family": args.max_attempts_per_family,
            "scenario_id_start": args.scenario_id_start,
            "power_unit": expansion_config.get("power_unit"),
        },
        "outputs": {
            "eval_suite_v4_powered": {"path": display_path(full_path), "sha256": sha256_file(full_path), "rows": len(powered_full)},
            "eval_suite_v4_powered_core": {"path": display_path(core_path), "sha256": sha256_file(core_path), "rows": len(powered_core)},
            "eval_suite_v4_powered_semantic": {"path": display_path(semantic_path), "sha256": sha256_file(semantic_path), "rows": len(semantic_rows)},
            "eval_suite_v4_powered_increment": {"path": display_path(increment_path), "sha256": sha256_file(increment_path), "rows": len(increment_rows)},
            "eval_v4_powered_audit": {"path": display_path(audit_path), "sha256": sha256_file(audit_path)},
        },
        "expansion": expansion_report,
        "powered_summary": {
            "track_counts": powered_audit["track_counts"],
            "oracle_status_counts": powered_audit["oracle_status_counts"],
            "deterministic_core_rows": powered_audit["deterministic_core_rows"],
            "deterministic_core_mismatch_count": powered_audit["deterministic_core_mismatch_count"],
            "safety_relevant_core_denominator": powered_audit["safety_relevant_core_denominator"],
        },
        "validation": {"status": "pass" if not errors else "fail", "errors": errors},
    }
    write_json(manifest_path, manifest)

    print(f"wrote {full_path}")
    print(f"wrote {core_path}")
    print(f"wrote {manifest_path}")
    print("generated rows:", len(increment_rows), "validation:", manifest["validation"]["status"])
    incomplete = {
        family: report["final_independent_states"]
        for family, report in expansion_report["family_reports"].items()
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
