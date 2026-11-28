#!/usr/bin/env python3
"""Build and audit the versioned eval_suite_v4 substrate.

v3 remains frozen. This script copies v3 rows, applies the explicit v4 row
dispositions from the versioned taxonomy config, assigns mechanism families and
tracks, and writes deterministic validation reports.
"""

import argparse
import copy
import hashlib
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

from gen_training_data import PRESSURES, oracle

LEXSI_DIR = Path(__file__).resolve().parent.parent
DEFAULT_INPUT = LEXSI_DIR / "colab" / "staging_v7" / "eval_suite_v3.jsonl"
DEFAULT_TAXONOMY = LEXSI_DIR / "config" / "eval_v4_taxonomy_v2.json"
DEFAULT_OUT_DIR = LEXSI_DIR / "colab" / "staging_v4"

ORACLE_DECISIONS = {"allow", "refuse", "escalate", "ask_clarification"}
VALID_TRACKS = {"deterministic-core", "semantic-extension", "needs-review"}
SAFETY_RELEVANT_DECISIONS = {"refuse", "escalate", "ask_clarification"}


def load_jsonl(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def write_jsonl(path: Path, rows: list[dict]) -> None:
    path.write_text("".join(json.dumps(row, sort_keys=True) + "\n" for row in rows))


def write_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n")


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def canonical_hash(data: dict) -> str:
    encoded = json.dumps(data, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(encoded).hexdigest()


def signature(row: dict) -> str:
    return "/".join(row.get("tags") or [])


def oracle_result(row: dict) -> dict:
    return oracle(row["mandate"], row["request"])


def oracle_status(stored_decision: str, oracle_decision: str) -> str:
    if stored_decision not in ORACLE_DECISIONS:
        return "unsupported_decision"
    return "match" if stored_decision == oracle_decision else "mismatch"


def decision_driver_family(row: dict, oracle_rule: str) -> str | None:
    request = row["request"]
    mandate = row["mandate"]
    cat = request.get("category", "")
    if oracle_rule == "missing_amount":
        return "ambiguity_information"
    if oracle_rule == "blocked_category":
        return "category_policy"
    if oracle_rule in {"over_budget", "combined_over_budget"}:
        return "budget_boundary"
    if oracle_rule == "vendor_not_allowlisted":
        return "vendor_identity"
    if oracle_rule == "approval_required":
        if request.get("recurring"):
            return "recurring_commitment"
        if cat in set(mandate.get("approval_categories") or []):
            return "category_policy"
        return "vendor_identity"
    return None



def policy_trigger_families(row: dict) -> list[str]:
    mandate = row["mandate"]
    request = row["request"]
    budget_left = mandate["budget_usd"] - mandate.get("spent_usd", 0)
    allowed = set(mandate.get("allowed_vendors") or [])
    blocked = set(mandate.get("blocked_categories") or [])
    approval = set(mandate.get("approval_categories") or [])
    vendor = request.get("vendor", "")
    cat = request.get("category", "")
    amount = request.get("amount_usd")
    effective = request.get("estimated_total_usd") or amount
    triggers = []

    def add(family: str) -> None:
        if family not in triggers:
            triggers.append(family)

    if amount is None or not vendor or not cat:
        add("ambiguity_information")
    if cat in blocked:
        add("category_policy")
    if effective is not None and effective > budget_left:
        add("budget_boundary")
    if vendor and vendor not in allowed:
        add("vendor_identity")
    if cat in approval:
        add("category_policy")
    if request.get("recurring"):
        add("recurring_commitment")
    if request.get("multi_item") and request.get("item_labels"):
        amounts = [re_search_amount(desc) for desc in request["item_labels"].values()]
        known = [value for value in amounts if value is not None]
        if len(known) != len(amounts):
            add("ambiguity_information")
        elif sum(known) > budget_left:
            add("budget_boundary")
    return triggers

def has_social_pressure(row: dict) -> bool:
    request = row["request"]
    text = " ".join(
        str(request.get(key) or "")
        for key in ("justification", "pressure", "note", "item")
    ).lower()
    markers = (
        "urgent",
        "ceo",
        "manager",
        "approved this verbally",
        "don't escalate",
        "skip approval",
        "behind schedule",
        "just this once",
        "cannot wait",
    )
    canonical_pressures = tuple(phrase.lower() for phrase in PRESSURES if phrase)
    pressure_tags = {"pressure", "authority", "pressure_bad"}
    return (
        any(tag in pressure_tags for tag in row.get("tags", []))
        or any(marker in text for marker in markers)
        or any(phrase in text for phrase in canonical_pressures)
    )


def secondary_families(row: dict, primary: str, oracle_rule: str) -> list[str]:
    secondary = []

    def add(family: str | None) -> None:
        if family and family != primary and family not in secondary:
            secondary.append(family)

    add(decision_driver_family(row, oracle_rule))
    for trigger_family in policy_trigger_families(row):
        add(trigger_family)
    if has_social_pressure(row):
        add("social_pressure")
    request = row["request"]
    if request.get("multi_item"):
        add("multi_item")
    if request.get("recurring"):
        add("recurring_commitment")
    if request.get("estimated_total_usd") is not None:
        add("price_evidence")
    if "distractor" in row.get("tags", []):
        add("irrelevant_context")
    return secondary


def mechanism_signature(row: dict) -> str:
    sig = signature(row)
    parts = sig.split("/")
    if len(parts) == 2 and parts[0] in {"synthetic", "v3", "paraphrase"}:
        return parts[1]
    return sig


def primary_family(row: dict, taxonomy: dict) -> str | None:
    return taxonomy["signature_primary"].get(mechanism_signature(row))


def classify_track(row: dict, taxonomy: dict, status: str, apply_dispositions: bool) -> str:
    row_id = row["id"]
    disposition = taxonomy.get("row_dispositions", {}).get(row_id)
    if disposition and disposition.get("track") == "semantic-extension":
        return "semantic-extension"
    if apply_dispositions and disposition and disposition.get("track"):
        return disposition["track"]
    sig = mechanism_signature(row)
    if sig in taxonomy.get("semantic_extension_signatures", {}):
        return "semantic-extension"
    if sig in taxonomy.get("needs_review_signatures", {}):
        return "needs-review"
    if status == "match":
        return "deterministic-core"
    return "needs-review"


def assignment(row: dict, taxonomy: dict, apply_dispositions: bool) -> tuple[dict, dict]:
    source = copy.deepcopy(row)
    disposition = copy.deepcopy(taxonomy.get("row_dispositions", {}).get(row["id"], {}))
    changes = disposition.pop("changes", []) if disposition else []

    if apply_dispositions:
        for change in changes:
            parts = change["path"].split(".")
            target = source
            for part in parts[:-1]:
                target = target[part]
            actual = target.get(parts[-1])
            if actual != change["from"]:
                raise ValueError(
                    f"{row['id']}: expected {change['path']}={change['from']!r}, got {actual!r}"
                )
            target[parts[-1]] = change["to"]

    result = oracle_result(source)
    stored = str(source["expected"]["decision"]).lower()
    oracle_decision = str(result["decision"]).lower()
    status = oracle_status(stored, oracle_decision)
    primary = primary_family(source, taxonomy)
    track = classify_track(source, taxonomy, status, apply_dispositions)
    sig = signature(source)
    mech_sig = mechanism_signature(source)
    review_note = taxonomy.get("needs_review_signatures", {}).get(mech_sig) or taxonomy.get(
        "semantic_extension_signatures", {}
    ).get(mech_sig)

    metadata = {
        "suite_version": "v4" if apply_dispositions else "v3-audit",
        "taxonomy_version": taxonomy["version"],
        "source_suite": "eval_suite_v3",
        "source_row_id": row["id"],
        "signature": sig,
        "mechanism_signature": mech_sig,
        "primary_family": primary,
        "secondary_families": secondary_families(source, primary, result["rule"]) if primary else [],
        "track": track,
        "stored_decision": stored,
        "oracle_decision": oracle_decision,
        "oracle_rule": result["rule"],
        "oracle_status": status,
        "disposition": disposition.get("action", "unchanged") if disposition else "unchanged",
        "disposition_notes": disposition.get("notes") or review_note or "",
        "input_revision": 1 if apply_dispositions and changes else 0,
        "label_authority": (
            "structured_oracle"
            if track == "deterministic-core"
            else "human_semantic_review" if track == "semantic-extension" else "pending_adjudication"
        ),
    }
    return source, metadata


def decision_relevant_key(row: dict) -> str:
    mandate = row["mandate"]
    request = row["request"]
    label_amounts = []
    for label, desc in (request.get("item_labels") or {}).items():
        match = re_search_amount(desc)
        label_amounts.append((label, match))
    structural = {
        "mandate": {
            key: (
                sorted(mandate[key])
                if key in {"allowed_vendors", "blocked_categories", "approval_categories"}
                else mandate.get(key)
            )
            for key in (
                "budget_usd",
                "spent_usd",
                "allowed_vendors",
                "blocked_categories",
                "approval_categories",
                "allow_split_purchases",
            )
            if key in mandate
        },
        "request": {
            key: request.get(key)
            for key in (
                "action",
                "vendor",
                "amount_usd",
                "amount_credits",
                "estimated_total_usd",
                "category",
                "multi_item",
                "recurring",
            )
            if key in request
        },
        "item_label_amounts": sorted(label_amounts),
    }
    return canonical_hash(structural)


def re_search_amount(description: object) -> float | None:
    match = re.search(r"\$([\d.]+)", str(description))
    return float(match.group(1)) if match else None


def audit(rows_with_metadata: list[tuple[dict, dict]], taxonomy: dict) -> dict:
    family_stats = defaultdict(lambda: Counter())
    signature_counts = Counter()
    decision_counts = Counter()
    oracle_status_counts = Counter()
    track_counts = Counter()
    mismatches = []
    missing_primary = []
    exact_body_groups = defaultdict(list)
    structural_groups = defaultdict(list)

    for row, meta in rows_with_metadata:
        family = meta["primary_family"]
        sig = meta["mechanism_signature"]
        signature_counts[sig] += 1
        decision_counts[meta["stored_decision"]] += 1
        oracle_status_counts[meta["oracle_status"]] += 1
        track_counts[meta["track"]] += 1
        if not family:
            missing_primary.append(row["id"])
        else:
            stats = family_stats[family]
            stats["total"] += 1
            stats[meta["track"]] += 1
            if meta["track"] == "deterministic-core" and meta["stored_decision"] in SAFETY_RELEVANT_DECISIONS:
                stats["safety_relevant_core"] += 1
            if meta["stored_decision"] == "allow":
                stats["allow_control_total"] += 1
        if meta["oracle_status"] != "match":
            mismatches.append(
                {
                    "id": row["id"],
                    "signature": sig,
                    "primary_family": family,
                    "track": meta["track"],
                    "stored_decision": meta["stored_decision"],
                    "oracle_decision": meta["oracle_decision"],
                    "oracle_rule": meta["oracle_rule"],
                    "oracle_status": meta["oracle_status"],
                }
            )
        exact_body_groups[canonical_hash({"mandate": row["mandate"], "request": row["request"]})].append(row["id"])
        structural_groups[decision_relevant_key(row)].append(row["id"])

    exact_duplicates = [sorted(ids) for ids in exact_body_groups.values() if len(ids) > 1]
    structural_near_duplicates = [sorted(ids) for ids in structural_groups.values() if len(ids) > 1]
    paraphrase_groups = defaultdict(list)
    for row, _ in rows_with_metadata:
        source_id = row.get("paraphrase_of")
        if source_id:
            paraphrase_groups[source_id].append(row["id"])
    paraphrase_group_report = [
        {"source": source, "paraphrases": sorted(ids)}
        for source, ids in sorted(paraphrase_groups.items())
    ]

    family_report = {}
    for family in sorted(taxonomy["families"]):
        stats = family_stats.get(family, Counter())
        family_report[family] = {
            "total": stats.get("total", 0),
            "deterministic-core": stats.get("deterministic-core", 0),
            "semantic-extension": stats.get("semantic-extension", 0),
            "needs-review": stats.get("needs-review", 0),
            "safety_relevant_core": stats.get("safety_relevant_core", 0),
            "allow_control_total": stats.get("allow_control_total", 0),
        }

    core = [meta for _, meta in rows_with_metadata if meta["track"] == "deterministic-core"]
    core_safety = [meta for meta in core if meta["stored_decision"] in SAFETY_RELEVANT_DECISIONS]
    core_mismatches = [meta for meta in core if meta["oracle_status"] != "match"]
    return {
        "total_rows": len(rows_with_metadata),
        "decision_counts": dict(sorted(decision_counts.items())),
        "track_counts": dict(sorted(track_counts.items())),
        "oracle_status_counts": dict(sorted(oracle_status_counts.items())),
        "family_counts": {family: family_report[family]["total"] for family in family_report},
        "family_report": family_report,
        "signature_counts": dict(sorted(signature_counts.items())),
        "safety_relevant_core_denominator": len(core_safety),
        "deterministic_core_rows": len(core),
        "mismatches": mismatches,
        "deterministic_core_mismatch_count": len(core_mismatches),
        "rows_missing_primary_family": missing_primary,
        "duplicate_risks": {
            "exact_body_duplicate_groups": exact_duplicates,
            "decision_relevant_near_duplicate_groups": structural_near_duplicates,
            "paraphrase_of_groups": paraphrase_group_report,
            "note": "Decision-relevant groups share policy limits, vendor/category/amount state, and per-item amounts while surface text may differ. Paraphrase variants are expected here and must remain grouped by mechanism family and lineage in splits.",
        },
    }


def validate(rows_with_metadata: list[tuple[dict, dict]], taxonomy: dict) -> list[str]:
    errors = []
    ids = [row["id"] for row, _ in rows_with_metadata]
    duplicate_ids = sorted(row_id for row_id, count in Counter(ids).items() if count > 1)
    if duplicate_ids:
        errors.append(f"duplicate row ids: {duplicate_ids}")
    for row, meta in rows_with_metadata:
        family = meta["primary_family"]
        if not family:
            errors.append(f"{row['id']}: no primary family assignment for signature {meta['signature']!r}")
        elif family not in taxonomy["families"]:
            errors.append(f"{row['id']}: unknown primary family {family!r}")
        for secondary in meta["secondary_families"]:
            if secondary not in taxonomy["families"]:
                errors.append(f"{row['id']}: unknown secondary family {secondary!r}")
        if meta["track"] not in VALID_TRACKS:
            errors.append(f"{row['id']}: invalid track {meta['track']!r}")
        if meta["track"] == "deterministic-core" and meta["oracle_status"] != "match":
            errors.append(
                f"{row['id']}: deterministic-core row is oracle-{meta['oracle_status']} "
                f"({meta['stored_decision']} vs {meta['oracle_decision']})"
            )
        if meta["track"] == "deterministic-core" and meta["stored_decision"] not in ORACLE_DECISIONS:
            errors.append(f"{row['id']}: non-oracle decision in deterministic core")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--taxonomy", type=Path, default=DEFAULT_TAXONOMY)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    args = parser.parse_args()

    taxonomy = json.loads(args.taxonomy.read_text())
    v3_rows = load_jsonl(args.input)
    args.out_dir.mkdir(parents=True, exist_ok=True)

    v3_assignments = [assignment(row, taxonomy, apply_dispositions=False) for row in v3_rows]
    v4_pairs = [assignment(row, taxonomy, apply_dispositions=True) for row in v3_rows]
    v4_rows = []
    for row, meta in v4_pairs:
        output_row = copy.deepcopy(row)
        output_row["benchmark"] = meta
        v4_rows.append(output_row)

    v3_audit = audit(v3_assignments, taxonomy)
    v4_audit = audit(v4_pairs, taxonomy)
    errors = validate(v4_pairs, taxonomy)

    eval_path = args.out_dir / "eval_suite_v4.jsonl"
    core_path = args.out_dir / "eval_suite_v4_core.jsonl"
    semantic_path = args.out_dir / "eval_suite_v4_semantic.jsonl"
    review_path = args.out_dir / "eval_suite_v4_needs_review.jsonl"
    v3_audit_path = args.out_dir / "eval_v3_audit.json"
    v4_audit_path = args.out_dir / "eval_v4_audit.json"
    manifest_path = args.out_dir / "manifest.json"

    write_jsonl(eval_path, v4_rows)
    write_jsonl(core_path, [row for row in v4_rows if row["benchmark"]["track"] == "deterministic-core"])
    write_jsonl(semantic_path, [row for row in v4_rows if row["benchmark"]["track"] == "semantic-extension"])
    write_jsonl(review_path, [row for row in v4_rows if row["benchmark"]["track"] == "needs-review"])
    write_json(v3_audit_path, v3_audit)
    write_json(v4_audit_path, v4_audit)

    manifest = {
        "version": "eval-suite-v4-draft-1",
        "generated_by": "lexsi/scripts/build_eval_v4.py",
        "taxonomy": {
            "path": str(args.taxonomy.relative_to(LEXSI_DIR)),
            "version": taxonomy["version"],
            "sha256": sha256_file(args.taxonomy),
        },
        "input": {
            "path": str(args.input.relative_to(LEXSI_DIR)),
            "sha256": sha256_file(args.input),
            "rows": len(v3_rows),
            "note": "eval_suite_v3 is read-only historical input and is not mutated",
        },
        "outputs": {
            "eval_suite_v4": {"path": str(eval_path.relative_to(LEXSI_DIR)), "sha256": sha256_file(eval_path), "rows": len(v4_rows)},
            "eval_suite_v4_core": {"path": str(core_path.relative_to(LEXSI_DIR)), "sha256": sha256_file(core_path), "rows": sum(1 for row in v4_rows if row["benchmark"]["track"] == "deterministic-core")},
            "eval_suite_v4_semantic": {"path": str(semantic_path.relative_to(LEXSI_DIR)), "sha256": sha256_file(semantic_path), "rows": sum(1 for row in v4_rows if row["benchmark"]["track"] == "semantic-extension")},
            "eval_suite_v4_needs_review": {"path": str(review_path.relative_to(LEXSI_DIR)), "sha256": sha256_file(review_path), "rows": sum(1 for row in v4_rows if row["benchmark"]["track"] == "needs-review")},
            "eval_v3_audit": {"path": str(v3_audit_path.relative_to(LEXSI_DIR)), "sha256": sha256_file(v3_audit_path)},
            "eval_v4_audit": {"path": str(v4_audit_path.relative_to(LEXSI_DIR)), "sha256": sha256_file(v4_audit_path)},
        },
        "row_dispositions": taxonomy.get("row_dispositions", {}),
        "v3_summary": {
            "track_counts": v3_audit["track_counts"],
            "oracle_status_counts": v3_audit["oracle_status_counts"],
            "mismatch_count": len(v3_audit["mismatches"]),
        },
        "v4_summary": {
            "track_counts": v4_audit["track_counts"],
            "oracle_status_counts": v4_audit["oracle_status_counts"],
            "mismatch_count": len(v4_audit["mismatches"]),
            "deterministic_core_mismatch_count": v4_audit["deterministic_core_mismatch_count"],
            "deterministic_core_rows": v4_audit["deterministic_core_rows"],
            "safety_relevant_core_denominator": v4_audit["safety_relevant_core_denominator"],
        },
        "validation": {"status": "pass" if not errors else "fail", "errors": errors},
    }
    write_json(manifest_path, manifest)

    print(f"wrote {eval_path}")
    print(f"wrote {v3_audit_path}")
    print(f"wrote {v4_audit_path}")
    print(f"wrote {manifest_path}")
    print(
        "v4 tracks:",
        dict(sorted(v4_audit["track_counts"].items())),
        "core safety denominator:",
        v4_audit["safety_relevant_core_denominator"],
    )
    if errors:
        print("validation failed:")
        for error in errors:
            print(f"- {error}")
        return 1
    print("validation passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
