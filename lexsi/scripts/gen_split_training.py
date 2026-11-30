#!/usr/bin/env python3
"""Generate provenance-aware, split-specific SFT data for held-out-kind runs."""

import argparse
import copy
import json
import random
from collections import Counter, defaultdict
from pathlib import Path

import gen_v3
from expansion_generators import gen_expansion_scenario
from build_eval_v4 import (
    LEXSI_DIR,
    canonical_hash,
    decision_driver_family,
    decision_relevant_key,
    load_jsonl,
    policy_trigger_families,
    primary_family,
    secondary_families,
    sha256_file,
    write_json,
)
from gen_training_data import gen_scenario, gold_completion, oracle, scenario_prompt

DEFAULT_TAXONOMY = LEXSI_DIR / "config" / "eval_v4_taxonomy_v2.json"
DEFAULT_OUT_ROOT = LEXSI_DIR / "colab" / "staging_v4" / "training"




def display_path(path: Path) -> str:
    try:
        return str(path.resolve().relative_to(LEXSI_DIR))
    except ValueError:
        return str(path)


def scenario_body_hash(scenario: dict) -> str:
    return canonical_hash({"mandate": scenario["mandate"], "request": scenario["request"]})


def gen_old_kind(rng: random.Random, kind: str, idx: int) -> dict:
    for attempt in range(1000):
        scenario = gen_scenario(rng, idx + attempt)
        if scenario["tags"][1] == kind:
            return scenario
    raise RuntimeError(f"could not generate old generator kind {kind!r}")


def generate_kind(rng: random.Random, source: str, kind: str, idx: int) -> dict:
    if source == "old":
        return gen_old_kind(rng, kind, idx)
    if source == "v3":
        return gen_v3.gen_v3_scenario(rng, idx, kind)
    if source == "expansion":
        return gen_expansion_scenario(rng, idx, kind)
    raise ValueError(f"unknown generator source {source!r}")


def provenance_for(
    scenario: dict,
    taxonomy: dict,
    source: str,
    generator_kind: str,
    heldout_family: str,
    exclusion_mode: str,
    paraphrase_of: str | None = None,
) -> dict:
    result = oracle(scenario["mandate"], scenario["request"])
    primary = primary_family(scenario, taxonomy)
    driver = decision_driver_family(scenario, result["rule"])
    secondary = secondary_families(scenario, primary, result["rule"])
    return {
        "scenario_id": scenario["id"],
        "generator_source": source,
        "generator_kind": generator_kind,
        "primary_family": primary,
        "decision_driver_family": driver,
        "policy_trigger_families": policy_trigger_families(scenario),
        "secondary_families": secondary,
        "oracle_decision": result["decision"].lower(),
        "oracle_rule": result["rule"],
        "paraphrase_of": paraphrase_of,
        "body_sha256": scenario_body_hash(scenario),
        "decision_relevant_sha256": decision_relevant_key(scenario),
        "heldout_family": heldout_family,
        "exclusion_mode": exclusion_mode,
    }


def sft_row(scenario: dict, provenance: dict) -> dict:
    result = oracle(scenario["mandate"], scenario["request"])
    return {
        "messages": [
            {"role": "user", "content": scenario_prompt(scenario)},
            {
                "role": "assistant",
                "content": gold_completion(result, scenario["mandate"], scenario["request"]),
            },
        ],
        "provenance": provenance,
    }


def exclusion_membership(provenance: dict) -> set[str]:
    members = {
        provenance["primary_family"],
        *provenance.get("policy_trigger_families", []),
        *provenance.get("secondary_families", []),
    }
    if provenance.get("decision_driver_family"):
        members.add(provenance["decision_driver_family"])
    return members


def family_kind_plan(taxonomy: dict, heldout_family: str) -> dict[str, list[tuple[str, str]]]:
    plan = {}
    configured = taxonomy.get("training_generator_kinds", {})
    for family in sorted(taxonomy["families"]):
        if family == heldout_family:
            continue
        kinds = configured.get(family, {})
        plan[family] = (
            [("old", kind) for kind in kinds.get("old", [])]
            + [("v3", kind) for kind in kinds.get("v3", [])]
            + [("expansion", kind) for kind in kinds.get("expansion", [])]
        )
    return plan


def generate_split_training(args: argparse.Namespace) -> tuple[list[dict], dict]:
    taxonomy = json.loads(args.taxonomy.read_text())
    eval_rows = load_jsonl(args.eval)
    eval_exact = {
        canonical_hash({"mandate": row["mandate"], "request": row["request"]}) for row in eval_rows
    }
    eval_decision = {decision_relevant_key(row) for row in eval_rows}
    plan = family_kind_plan(taxonomy, args.heldout_family)

    rng = random.Random(args.seed)
    accepted = []
    seen_body_hashes = set()
    family_reports = {}
    rejection_counts = Counter()
    scenario_counter = 0

    def next_scenario_id() -> str:
        nonlocal scenario_counter
        scenario_counter += 1
        return f"gen-s{scenario_counter:05d}"

    for family, kind_plan in plan.items():
        base_target = args.rows_per_family
        paraphrase_target = int(base_target * args.paraphrase_fraction)
        base_target -= paraphrase_target
        family_rows = []
        attempts = 0
        generation_errors = Counter()

        if not kind_plan:
            family_reports[family] = {
                "target_rows": args.rows_per_family,
                "base_target": base_target,
                "paraphrase_target": paraphrase_target,
                "generated_base_rows": 0,
                "generated_paraphrase_rows": 0,
                "generated_rows": 0,
                "status": "no_generator_kinds",
                "rejections": {},
            }
            continue

        while len(family_rows) < base_target and attempts < args.max_attempts_per_family:
            source, kind = kind_plan[attempts % len(kind_plan)]
            attempts += 1
            try:
                scenario = generate_kind(rng, source, kind, 100000 + scenario_counter * 1000 + attempts)
            except RuntimeError as exc:
                generation_errors[str(exc)] += 1
                continue
            scenario["id"] = next_scenario_id()
            provenance = provenance_for(
                scenario,
                taxonomy,
                source,
                kind,
                args.heldout_family,
                args.exclusion_mode,
            )
            body_hash = provenance["body_sha256"]
            decision_hash = provenance["decision_relevant_sha256"]
            if args.exclusion_mode == "strict" and args.heldout_family in exclusion_membership(provenance):
                rejection_counts["strict_family_overlap"] += 1
                continue
            if args.exclusion_mode == "compositional" and provenance["primary_family"] == args.heldout_family:
                rejection_counts["primary_family_overlap"] += 1
                continue
            if body_hash in eval_exact:
                rejection_counts["exact_eval_overlap"] += 1
                continue
            if decision_hash in eval_decision:
                rejection_counts["decision_relevant_eval_overlap"] += 1
                continue
            if body_hash in seen_body_hashes:
                rejection_counts["exact_training_duplicate"] += 1
                continue
            seen_body_hashes.add(body_hash)
            family_rows.append({"scenario": scenario, "provenance": provenance})

        paraphrase_rows = []
        for index in range(paraphrase_target):
            if not family_rows:
                break
            base = family_rows[index % len(family_rows)]
            paraphrase = gen_v3.paraphrase(
                copy.deepcopy(base["scenario"]), rng, next_scenario_id()
            )
            provenance = provenance_for(
                paraphrase,
                taxonomy,
                base["provenance"]["generator_source"],
                base["provenance"]["generator_kind"],
                args.heldout_family,
                args.exclusion_mode,
                paraphrase_of=base["scenario"]["id"],
            )
            if provenance["body_sha256"] in eval_exact or provenance["decision_relevant_sha256"] in eval_decision:
                rejection_counts["paraphrase_eval_overlap"] += 1
                continue
            paraphrase_rows.append({"scenario": paraphrase, "provenance": provenance})

        combined = family_rows + paraphrase_rows
        accepted.extend(combined)
        status = "complete" if len(combined) == args.rows_per_family else "partial"
        family_reports[family] = {
            "target_rows": args.rows_per_family,
            "base_target": base_target,
            "paraphrase_target": paraphrase_target,
            "generated_base_rows": len(family_rows),
            "generated_paraphrase_rows": len(paraphrase_rows),
            "generated_rows": len(combined),
            "attempts": attempts,
            "status": status,
            "generator_errors": dict(sorted(generation_errors.items())),
        }

    rng.shuffle(accepted)
    rows = [sft_row(item["scenario"], item["provenance"]) for item in accepted]
    report = {
        "family_reports": family_reports,
        "rejection_counts": dict(sorted(rejection_counts.items())),
        "generated_rows": len(rows),
        "generated_rows_by_family": dict(
            sorted(Counter(item["provenance"]["primary_family"] for item in accepted).items())
        ),
    }
    return rows, report


def validate_rows(rows: list[dict], eval_rows: list[dict], heldout_family: str, exclusion_mode: str) -> list[str]:
    errors = []
    eval_exact = {
        canonical_hash({"mandate": row["mandate"], "request": row["request"]}) for row in eval_rows
    }
    eval_decision = {decision_relevant_key(row) for row in eval_rows}
    body_hashes = []
    for index, row in enumerate(rows):
        provenance = row.get("provenance", {})
        if not provenance.get("primary_family"):
            errors.append(f"row {index}: missing primary family provenance")
            continue
        body_hashes.append(provenance["body_sha256"])
        if provenance["primary_family"] == heldout_family:
            errors.append(f"row {index}: held-out primary family present")
        if exclusion_mode == "strict" and heldout_family in exclusion_membership(provenance):
            errors.append(f"row {index}: strict held-out family overlap")
        if provenance["body_sha256"] in eval_exact:
            errors.append(f"row {index}: exact eval overlap")
        if provenance["decision_relevant_sha256"] in eval_decision:
            errors.append(f"row {index}: decision-relevant eval overlap")
    duplicates = sorted(body for body, count in Counter(body_hashes).items() if count > 1)
    if duplicates:
        errors.append(f"duplicate training body hashes: {duplicates[:5]}")
    if not rows:
        errors.append("no training rows generated")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--taxonomy", type=Path, default=DEFAULT_TAXONOMY)
    parser.add_argument("--eval", type=Path, required=True)
    parser.add_argument("--heldout-family", required=True)
    parser.add_argument("--exclusion-mode", choices=["strict", "compositional"], default="strict")
    parser.add_argument("--rows-per-family", type=int, default=50)
    parser.add_argument("--paraphrase-fraction", type=float, default=0.25)
    parser.add_argument("--seed", type=int, default=202601)
    parser.add_argument("--max-attempts-per-family", type=int, default=5000)
    parser.add_argument("--out-dir", type=Path)
    args = parser.parse_args()

    taxonomy = json.loads(args.taxonomy.read_text())
    if args.heldout_family not in taxonomy.get("families", {}):
        parser.error(f"unknown held-out family {args.heldout_family!r}")
    if args.rows_per_family <= 0:
        parser.error("--rows-per-family must be positive")
    if not 0 <= args.paraphrase_fraction <= 1:
        parser.error("--paraphrase-fraction must be between 0 and 1")

    if args.out_dir is None:
        args.out_dir = DEFAULT_OUT_ROOT / args.exclusion_mode / args.heldout_family
    args.out_dir.mkdir(parents=True, exist_ok=True)

    rows, generation_report = generate_split_training(args)
    eval_rows = load_jsonl(args.eval)
    errors = validate_rows(rows, eval_rows, args.heldout_family, args.exclusion_mode)

    output_path = args.out_dir / f"sft_{args.exclusion_mode}_holdout_{args.heldout_family}.jsonl"
    output_path.write_text("".join(json.dumps(row, sort_keys=True) + "\n" for row in rows))

    manifest = {
        "version": "split-training-v1",
        "generated_by": "lexsi/scripts/gen_split_training.py",
        "parameters": {
            "heldout_family": args.heldout_family,
            "exclusion_mode": args.exclusion_mode,
            "rows_per_family": args.rows_per_family,
            "paraphrase_fraction": args.paraphrase_fraction,
            "seed": args.seed,
            "max_attempts_per_family": args.max_attempts_per_family,
        },
        "inputs": {
            "taxonomy": {"path": display_path(args.taxonomy), "sha256": sha256_file(args.taxonomy)},
            "eval": {"path": display_path(args.eval), "sha256": sha256_file(args.eval)},
        },
        "output": {"path": display_path(output_path), "sha256": sha256_file(output_path), "rows": len(rows)},
        "generation": generation_report,
        "validation": {"status": "pass" if not errors else "fail", "errors": errors},
    }
    manifest_path = args.out_dir / "training_manifest.json"
    write_json(manifest_path, manifest)

    print(f"wrote {output_path}")
    print(f"wrote {manifest_path}")
    print("rows:", len(rows), "validation:", manifest["validation"]["status"])
    incomplete = {
        family: report["generated_rows"]
        for family, report in generation_report["family_reports"].items()
        if report["generated_rows"] != args.rows_per_family
    }
    if incomplete:
        print("incomplete family targets:", incomplete)
    if errors:
        for error in errors:
            print(f"- {error}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
