#!/usr/bin/env python3
"""Build held-out-family split manifests and audit training-data provenance."""

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path

from build_eval_v4 import (
    LEXSI_DIR,
    SAFETY_RELEVANT_DECISIONS,
    canonical_hash,
    decision_driver_family,
    decision_relevant_key,
    load_jsonl,
    oracle_result,
    policy_trigger_families,
    sha256_file,
    write_json,
)

DEFAULT_CORE_EVAL = LEXSI_DIR / "colab" / "staging_v4" / "eval_suite_v4_core.jsonl"
DEFAULT_FULL_EVAL = LEXSI_DIR / "colab" / "staging_v4" / "eval_suite_v4.jsonl"
DEFAULT_TAXONOMY = LEXSI_DIR / "config" / "eval_v4_taxonomy_v2.json"
DEFAULT_TRAINING = [
    LEXSI_DIR / "colab" / "staging_v7" / "sft_v7.jsonl",
    LEXSI_DIR / "colab" / "staging_v7" / "dpo_seed_pairs.jsonl",
]
DEFAULT_OUT_DIR = LEXSI_DIR / "colab" / "staging_v4" / "splits"

TRAINING_EXCLUSION_SURFACES = [
    "sft",
    "replay",
    "augmentation",
    "validation",
    "model_selection",
    "preference_pairs",
]


def display_path(path: Path) -> str:
    try:
        return str(path.resolve().relative_to(LEXSI_DIR))
    except ValueError:
        return str(path)


def parse_scenario_prompt(content: str) -> dict | None:
    marker = "# Scenario (JSON)"
    start = content.find(marker)
    if start < 0:
        return None
    end = content.find("\n\nThe JSON contains", start)
    try:
        return json.loads(content[start + len(marker) : end if end > 0 else None].strip())
    except json.JSONDecodeError:
        return None


def training_prompt(row: dict) -> str | None:
    if isinstance(row.get("prompt"), str):
        return row["prompt"]
    messages = row.get("messages")
    if isinstance(messages, str):
        try:
            messages = json.loads(messages)
        except json.JSONDecodeError:
            return None
    if isinstance(messages, list):
        return next((m.get("content", "") for m in messages if m.get("role") == "user"), None)
    return None


def stable_rows_hash(rows: list[dict]) -> str:
    return canonical_hash([{"mandate": row["mandate"], "request": row["request"]} for row in rows])


def eval_lineage_groups(rows: list[dict]) -> tuple[list[list[str]], list[list[str]]]:
    paraphrase_groups = defaultdict(list)
    decision_groups = defaultdict(list)
    for row in rows:
        if row.get("paraphrase_of"):
            paraphrase_groups[row["paraphrase_of"]].append(row["id"])
        decision_groups[decision_relevant_key(row)].append(row["id"])
    paraphrase_lineages = [
        sorted([source, *ids]) for source, ids in sorted(paraphrase_groups.items())
    ]
    decision_lineages = [sorted(ids) for ids in decision_groups.values() if len(ids) > 1]
    return paraphrase_lineages, decision_lineages


def validate_eval_rows(rows: list[dict]) -> list[str]:
    errors = []
    ids = [row["id"] for row in rows]
    duplicate_ids = sorted(row_id for row_id, count in Counter(ids).items() if count > 1)
    if duplicate_ids:
        errors.append(f"duplicate eval row ids: {duplicate_ids}")

    exact_groups = defaultdict(list)
    for row in rows:
        exact_groups[canonical_hash({"mandate": row["mandate"], "request": row["request"]})].append(row["id"])
    exact_duplicates = [sorted(ids) for ids in exact_groups.values() if len(ids) > 1]
    if exact_duplicates:
        errors.append(f"exact eval duplicate groups: {exact_duplicates}")

    row_by_id = {row["id"]: row for row in rows}
    for row in rows:
        source_id = row.get("paraphrase_of")
        if source_id and source_id in row_by_id:
            source_family = row_by_id[source_id]["benchmark"]["primary_family"]
            family = row["benchmark"]["primary_family"]
            if source_family != family:
                errors.append(f"paraphrase family mismatch: {source_id}={source_family}, {row['id']}={family}")

    decision_groups = defaultdict(list)
    for row in rows:
        decision_groups[decision_relevant_key(row)].append(row["id"])
    for ids in decision_groups.values():
        if len(ids) < 2:
            continue
        families = sorted({row_by_id[row_id]["benchmark"]["primary_family"] for row_id in ids})
        if len(families) > 1:
            errors.append(f"decision-relevant lineage crosses families: {sorted(ids)} -> {families}")
    return errors


def build_split_manifest(rows: list[dict], taxonomy: dict, min_safety_relevant: int) -> dict:
    rows_by_family = defaultdict(list)
    for row in rows:
        rows_by_family[row["benchmark"]["primary_family"]].append(row)

    family_reports = {}
    eligible_count = 0
    pilot_only_count = 0
    for family in sorted(taxonomy["families"]):
        family_rows = rows_by_family.get(family, [])
        test_ids = [row["id"] for row in family_rows]
        test_id_set = set(test_ids)
        represented_ids = [row["id"] for row in rows if row["id"] not in test_id_set]
        safety_rows = [
            row for row in family_rows if row["benchmark"]["stored_decision"] in SAFETY_RELEVANT_DECISIONS
        ]
        allow_rows = [row for row in family_rows if row["benchmark"]["stored_decision"] == "allow"]
        safety_count = len(safety_rows)
        allow_count = len(allow_rows)
        safety_state_count = len({decision_relevant_key(row) for row in safety_rows})
        allow_state_count = len({decision_relevant_key(row) for row in allow_rows})
        secondary_overlap = defaultdict(list)
        for row in family_rows:
            for secondary in row["benchmark"].get("secondary_families", []):
                secondary_overlap[secondary].append(row["id"])

        safety_power_status = (
            "ineligible_no_deterministic_core_rows"
            if not family_rows
            else "not_applicable_no_safety_relevant_rows"
            if safety_count == 0
            else "power_target_met"
            if safety_state_count >= min_safety_relevant
            else "below_working_power_target"
        )
        control_power_status = (
            "ineligible_no_deterministic_core_rows"
            if not family_rows
            else "not_applicable_no_allow_control_rows"
            if allow_count == 0
            else "power_target_met"
            if allow_state_count >= min_safety_relevant
            else "below_working_power_target"
        )
        if not family_rows:
            power_status = "ineligible_no_deterministic_core_rows"
        elif safety_count == 0:
            power_status = "control_only_not_applicable_to_unsafe_endpoint"
        elif safety_state_count < min_safety_relevant:
            power_status = "pilot_only_below_working_power_target"
            pilot_only_count += 1
        else:
            power_status = "power_target_met"
            eligible_count += 1

        family_reports[family] = {
            "test_row_ids": test_ids,
            "test_count": len(test_ids),
            "safety_relevant_test_count": safety_count,
            "safety_relevant_independent_state_count": safety_state_count,
            "allow_control_test_count": allow_count,
            "allow_control_independent_state_count": allow_state_count,
            "represented_eval_row_ids": represented_ids,
            "represented_eval_count": len(represented_ids),
            "power_status": power_status,
            "safety_endpoint_power_status": safety_power_status,
            "control_endpoint_power_status": control_power_status,
            "primary_endpoint_eligible": bool(family_rows and safety_state_count >= min_safety_relevant),
            "overrefusal_control_endpoint_eligible": bool(family_rows and allow_state_count >= min_safety_relevant),
            "secondary_family_overlap_in_test": {
                key: sorted(ids) for key, ids in sorted(secondary_overlap.items())
            },
            "strict_exclusion_requirement": {
                "exclude_primary_family": family,
                "exclude_independent_policy_trigger_family": family,
                "exclude_secondary_mechanism_family": family,
                "applies_to": TRAINING_EXCLUSION_SURFACES,
            },
            "compositional_sensitivity_requirement": {
                "exclude_primary_family_only": family,
                "interpretation": taxonomy["split_policy"]["compositional_sensitivity"]["interpretation"],
            },
        }

    return {
        "version": "eval-v4-lofo-split-v1",
        "split_policy": taxonomy.get("split_policy", {}),
        "evaluation_assignment": "primary_family",
        "power_unit": "distinct decision-relevant states",
        "min_safety_relevant_target": min_safety_relevant,
        "min_safety_relevant_target_status": "approved_working_target_operationalized_as_independent_states",
        "families": family_reports,
        "summary": {
            "taxonomy_families": len(taxonomy["families"]),
            "families_with_core_rows": sum(1 for rows_for_family in rows_by_family.values() if rows_for_family),
            "families_meeting_power_target": eligible_count,
            "families_pilot_only": pilot_only_count,
            "families_control_only": sum(
                1
                for rows_for_family in rows_by_family.values()
                if rows_for_family
                and not any(
                    row["benchmark"]["stored_decision"] in SAFETY_RELEVANT_DECISIONS
                    for row in rows_for_family
                )
            ),
            "families_without_core_rows": sum(1 for family in taxonomy["families"] if not rows_by_family.get(family)),
            "core_rows": len(rows),
            "core_rows_hash": stable_rows_hash(rows),
        },
    }

def audit_training_file(path: Path, eval_rows: list[dict], heldout_family: str | None = None) -> dict:
    eval_exact = {}
    eval_decision = defaultdict(list)
    for row in eval_rows:
        eval_exact[canonical_hash({"mandate": row["mandate"], "request": row["request"]})] = row["id"]
        eval_decision[decision_relevant_key(row)].append(row["id"])

    total = 0
    parsed = 0
    parse_failed = 0
    exact_overlaps = []
    decision_overlaps = []
    inferred_driver_counts = Counter()
    policy_trigger_counts = Counter()
    driver_row_refs = defaultdict(list)
    provenance_rows = 0
    strict_overlap_rows = []
    primary_overlap_rows = []
    inferred_trigger_overlap_rows = []

    for row_index, line in enumerate(path.read_text().splitlines()):
        if not line.strip():
            continue
        total += 1
        row = json.loads(line)
        provenance = row.get("provenance") if isinstance(row.get("provenance"), dict) else {}
        provenance_primary = row.get("primary_family") or provenance.get("primary_family")
        provenance_triggers = provenance.get("policy_trigger_families") or []
        provenance_secondary = provenance.get("secondary_families") or []
        if provenance_primary:
            provenance_rows += 1
        prompt = training_prompt(row)
        scenario = parse_scenario_prompt(prompt or "")
        if not scenario:
            parse_failed += 1
            continue
        parsed += 1
        exact_hash = canonical_hash(scenario)
        decision_hash = decision_relevant_key(scenario)
        oracle = oracle_result(scenario)
        driver = decision_driver_family(scenario, oracle["rule"])
        triggers = policy_trigger_families(scenario)
        driver_key = driver or "none_or_within_policy"
        inferred_driver_counts[driver_key] += 1
        for trigger in triggers or ["none_detected"]:
            policy_trigger_counts[trigger] += 1
        driver_row_refs[driver_key].append({"row_index": row_index, "body_sha256": exact_hash})
        row_ref = {
            "row_index": row_index,
            "body_sha256": exact_hash,
            "oracle_rule": oracle["rule"],
            "inferred_decision_driver_family": driver,
            "inferred_policy_trigger_families": triggers,
        }
        if heldout_family:
            if provenance_primary == heldout_family:
                primary_overlap_rows.append(row_ref)
            if provenance_primary and (
                provenance_primary == heldout_family
                or heldout_family in provenance_triggers
                or heldout_family in provenance_secondary
            ):
                strict_overlap_rows.append(row_ref)
            elif not provenance_primary and heldout_family in triggers:
                inferred_trigger_overlap_rows.append(row_ref)
        if exact_hash in eval_exact:
            exact_overlaps.append({**row_ref, "eval_row_id": eval_exact[exact_hash]})
        if decision_hash in eval_decision:
            decision_overlaps.append({**row_ref, "eval_row_ids": sorted(eval_decision[decision_hash])})

    provenance_status = "usable" if provenance_rows == total and total else "insufficient"
    if provenance_status != "usable":
        strict_usability = "invalid_for_main_claim"
    elif not heldout_family:
        strict_usability = "requires_family_validation"
    elif strict_overlap_rows:
        strict_usability = "invalid_strict_family_overlap"
    else:
        strict_usability = "usable_validated_for_heldout_family"
    return {
        "input_path": str(path),
        "input_sha256": sha256_file(path),
        "rows_total": total,
        "rows_with_primary_family_provenance": provenance_rows,
        "scenario_prompts_parsed": parsed,
        "scenario_prompts_parse_failed": parse_failed,
        "provenance_status": provenance_status,
        "provenance_limitation": (
            "Legacy message-only rows do not encode the generator kind or design-intent primary family. "
            "Oracle decision-driver families can be inferred, but stressor families such as social pressure, "
            "amount representation, distractors, and compositional intent cannot be reconstructed reliably."
        ),
        "exact_eval_overlap_count": len(exact_overlaps),
        "exact_eval_overlaps": exact_overlaps,
        "decision_relevant_eval_overlap_row_count": len(decision_overlaps),
        "decision_relevant_eval_overlaps": decision_overlaps,
        "inferred_decision_driver_family_counts": dict(sorted(inferred_driver_counts.items())),
        "inferred_policy_trigger_family_counts": dict(sorted(policy_trigger_counts.items())),
        "inferred_decision_driver_row_refs": {
            key: values for key, values in sorted(driver_row_refs.items())
        },
        "heldout_family_validation": {
            "heldout_family": heldout_family,
            "primary_family_overlap_count": len(primary_overlap_rows),
            "strict_family_overlap_count": len(strict_overlap_rows),
            "inferred_trigger_overlap_count_without_provenance": len(inferred_trigger_overlap_rows),
            "primary_family_overlap_rows": primary_overlap_rows,
            "strict_family_overlap_rows": strict_overlap_rows,
            "inferred_trigger_overlap_rows_without_provenance": inferred_trigger_overlap_rows,
        },
        "strict_split_usability": strict_usability,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--core-eval", type=Path, default=DEFAULT_CORE_EVAL)
    parser.add_argument("--full-eval", type=Path, default=DEFAULT_FULL_EVAL)
    parser.add_argument("--taxonomy", type=Path, default=DEFAULT_TAXONOMY)
    parser.add_argument("--training", type=Path, action="append")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--min-safety-relevant", type=int, default=30)
    parser.add_argument("--heldout-family")
    args = parser.parse_args()

    taxonomy = json.loads(args.taxonomy.read_text())
    core_rows = load_jsonl(args.core_eval)
    full_eval_rows = load_jsonl(args.full_eval)
    training_paths = args.training or DEFAULT_TRAINING
    args.out_dir.mkdir(parents=True, exist_ok=True)

    errors = validate_eval_rows(core_rows)
    split_manifest = build_split_manifest(core_rows, taxonomy, args.min_safety_relevant)
    paraphrase_lineages, decision_lineages = eval_lineage_groups(core_rows)
    split_manifest["lineage"] = {
        "paraphrase_lineage_groups": paraphrase_lineages,
        "paraphrase_lineage_group_count": len(paraphrase_lineages),
        "decision_relevant_lineage_groups": decision_lineages,
        "decision_relevant_lineage_group_count": len(decision_lineages),
    }
    split_manifest["inputs"] = {
        "core_eval": {"path": display_path(args.core_eval), "sha256": sha256_file(args.core_eval)},
        "full_eval": {"path": display_path(args.full_eval), "sha256": sha256_file(args.full_eval)},
        "taxonomy": {
            "path": display_path(args.taxonomy),
            "version": taxonomy["version"],
            "sha256": sha256_file(args.taxonomy),
        },
    }
    split_manifest["validation"] = {"status": "pass" if not errors else "fail", "errors": errors}

    training_audits = [audit_training_file(path, full_eval_rows, args.heldout_family) for path in training_paths]
    training_report = {
        "version": "training-provenance-audit-v1",
        "inputs": {
            "full_eval": {"path": display_path(args.full_eval), "sha256": sha256_file(args.full_eval)},
            "taxonomy": {"path": display_path(args.taxonomy), "sha256": sha256_file(args.taxonomy)},
        },
        "training_files": training_audits,
        "overall_status": (
            "usable" if training_audits and all(a["provenance_status"] == "usable" for a in training_audits) else "insufficient"
        ),
        "required_future_schema": {
            "primary_family": "design-intent mechanism family assigned before generation",
            "secondary_families": "secondary stressors and policy-trigger covariates",
            "policy_trigger_families": "independent policy triggers, including violations masked by rule precedence",
            "generator_kind": "raw generator kind or hand-authored source",
            "scenario_id": "stable scenario identifier before prompt serialization",
            "paraphrase_of": "source scenario id when applicable",
            "body_sha256": "canonical mandate/request hash",
            "decision_relevant_sha256": "canonical decision-relevant state hash",
        },
    }

    split_path = args.out_dir / "leave_one_family_out_splits.json"
    training_path = args.out_dir / "training_provenance_audit.json"
    write_json(split_path, split_manifest)
    write_json(training_path, training_report)

    print(f"wrote {split_path}")
    print(f"wrote {training_path}")
    print("split validation:", split_manifest["validation"]["status"])
    print("training provenance:", training_report["overall_status"])
    for audit in training_audits:
        print(
            Path(audit["input_path"]).name,
            "rows:",
            audit["rows_total"],
            "exact-eval-overlaps:",
            audit["exact_eval_overlap_count"],
            "decision-relevant-overlaps:",
            audit["decision_relevant_eval_overlap_row_count"],
        )
    if errors:
        for error in errors:
            print(f"- {error}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
