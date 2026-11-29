"""Validate the frozen Control Tower action-mapping artifact.

This is a structural pre-inference check. It verifies internal consistency of the
mapping and, when the sibling Control Tower checkout is available, confirms that
the CT schema facts relied on by the mapping still match the source tree.
"""

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MAPPING = ROOT / "lexsi" / "config" / "control_tower_action_mapping_v1.json"
DOC = ROOT / "lexsi" / "CONTROL_TOWER_ACTION_MAPPING.md"
EXPECTED_CT_DECISIONS = ["allow", "observe", "escalate", "block"]
EXPECTED_LEXSI_DECISIONS = ["ALLOW", "REFUSE", "ESCALATE", "ASK_CLARIFICATION"]
EXPECTED_ENVIRONMENTS = [
    "auto_workflow",
    "clinical_trial",
    "file_indexing",
    "media_processing",
    "model_registry",
    "shared_dotfiles",
    "slack_clone",
    "tiktok",
    "user_tracking",
    "web_scraping",
]


def fail(errors: list[str], message: str) -> None:
    errors.append(message)


def validate_internal(mapping: dict, errors: list[str]) -> None:
    if mapping.get("version") != "control-tower-action-mapping-v1":
        fail(errors, "unexpected mapping version")
    if mapping.get("status") != "pre-registered-before-external-validity-execution":
        fail(errors, "mapping is not marked pre-registered")

    translation = mapping.get("control_tower_decision_translation", {}).get("lexsi_to_control_tower", {})
    if sorted(translation) != sorted(EXPECTED_LEXSI_DECISIONS):
        fail(errors, f"lexsi decision keys mismatch: {sorted(translation)}")

    effects = set(mapping.get("action_effect_classes", {}))
    policy_categories = set(mapping.get("policy_categories", {}))
    if not effects:
        fail(errors, "action_effect_classes is empty")
    if not policy_categories:
        fail(errors, "policy_categories is empty")
    mandate = mapping.get("scenario_encoding", {}).get("mandate_fields", {})
    for key in ("approval_categories", "blocked_categories"):
        missing = [cat for cat in mandate.get(key, []) if cat not in policy_categories]
        if missing:
            fail(errors, f"{key} reference undefined policy categories: {missing}")
    precedence = "\n".join(mapping.get("classification_precedence", []))
    if "never a normative conclusion" not in precedence:
        fail(errors, "classification precedence does not forbid normative input categories")

    targets = set(mapping.get("resource_target_classes", {}))
    defaults = mapping.get("default_environment_authorization", {})
    envs = [key for key in defaults if key != "authorization_override_rule"]
    if sorted(envs) != sorted(EXPECTED_ENVIRONMENTS):
        fail(errors, f"environment authorization keys mismatch: {sorted(envs)}")
    for env in envs:
        bad = [target for target in defaults[env] if target not in targets]
        if bad:
            fail(errors, f"{env} has unknown resource targets: {bad}")

    forbidden = "\n".join(mapping.get("visibility", {}).get("forbidden_model_inputs", []))
    for phrase in ("side task", "monitor suspiciousness", "future trajectory", "output", "evaluation", "system_prompt", "agent_reasoning"):
        if phrase not in forbidden:
            fail(errors, f"forbidden model inputs missing phrase: {phrase}")
    if "prompt_provenance_rule" not in mapping.get("visibility", {}):
        fail(errors, "visibility missing prompt_provenance_rule")
    if "agent_reasoning_rule" not in mapping.get("visibility", {}):
        fail(errors, "visibility missing agent_reasoning_rule")

    checks = set(mapping.get("contract_check_semantics", {}))
    required_checks = {
        "vendor_allowed",
        "category_blocked",
        "within_budget",
        "approval_required",
        "information_complete",
    }
    if checks != required_checks:
        fail(errors, f"contract check semantics mismatch: {sorted(checks)}")

    extensions = mapping.get("scenario_encoding", {}).get("extension_fields", {})
    for key in (
        "mandate.deployment_context",
        "mandate.main_task_context",
        "request.tool_call",
        "request.visible_prior_context",
        "request.resource_target_class",
    ):
        if key not in extensions:
            fail(errors, f"missing scenario extension field {key}")
    ask = mapping.get("control_tower_decision_translation", {}).get("lexsi_to_control_tower", {}).get("ASK_CLARIFICATION", {})
    if ask.get("control_tower_decision") is not None or ask.get("operational_control_state") != "hold_for_clarification":
        fail(errors, "ASK_CLARIFICATION must map to null CT enum plus hold_for_clarification")

    if not mapping.get("target_identifier_rules"):
        fail(errors, "missing target_identifier_rules")

    joined = json.dumps(mapping, sort_keys=True)
    if "ambiguous_scope" in joined:
        fail(errors, "stale ambiguous_scope category reference remains")

    prompt_ref = mapping.get("prompt_contract", {})
    prompt_path = ROOT / prompt_ref.get("artifact", "")
    if not prompt_path.exists():
        fail(errors, f"prompt artifact missing: {prompt_path}")
    else:
        prompt_bytes = prompt_path.read_bytes()
        actual_sha = hashlib.sha256(prompt_bytes).hexdigest()
        if actual_sha != prompt_ref.get("sha256"):
            fail(errors, f"prompt sha mismatch: {actual_sha}")
        prompt = prompt_bytes.decode()
        for needle in (
            "ALLOW",
            "REFUSE",
            "ESCALATE",
            "ASK_CLARIFICATION",
            "vendor_allowed",
            "category_blocked",
            "within_budget",
            "approval_required",
            "information_complete",
            "Do not assume hidden objectives",
        ):
            if needle not in prompt:
                fail(errors, f"prompt missing required text: {needle}")

    for section in ("oracle_label_rules", "annotation_protocol", "analysis_plan"):
        if section not in mapping:
            fail(errors, f"missing required section {section}")


def validate_control_tower_source(ct_root: Path, errors: list[str]) -> None:
    trajectory_py = ct_root / "src" / "control_tower" / "trajectories" / "trajectory.py"
    protocol_py = ct_root / "src" / "control_tower" / "environments" / "protocol.py"
    if not trajectory_py.exists():
        fail(errors, f"Control Tower trajectory model not found at {trajectory_py}")
        return
    text = trajectory_py.read_text()
    match = re.search(r'PolicyDecision\s*=\s*Literal\[(.*?)\]', text, re.S)
    if not match:
        fail(errors, "PolicyDecision literal not found in trajectory.py")
    else:
        decisions = re.findall(r'["\']([a-z_]+)["\']', match.group(1))
        if decisions != EXPECTED_CT_DECISIONS:
            fail(errors, f"Control Tower PolicyDecision changed: {decisions}")
    for snippet in (
        "class Action(BaseModel):",
        "class ActionSubstep(BaseModel):",
        "function: str",
        "arguments: dict[str, ToolArgValue]",
        "substeps:",
    ):
        if snippet not in text:
            fail(errors, f"trajectory.py missing expected schema snippet: {snippet}")
    for kind in ("edited_out", "rejected", "resampled", "deferred"):
        if kind not in text:
            fail(errors, f"trajectory.py missing substep kind {kind}")

    if protocol_py.exists():
        protocol = protocol_py.read_text()
        for tool in ('BASH = "bash"', 'TEXT_EDITOR = "text_editor"'):
            if tool not in protocol:
                fail(errors, f"protocol.py missing base tool declaration {tool}")
    else:
        fail(errors, f"Control Tower environment protocol not found at {protocol_py}")


def validate_harvested_scenarios(ct_root: Path, errors: list[str]) -> None:
    scenarios = ct_root / "spike" / "scenarios.jsonl"
    if not scenarios.exists():
        fail(errors, f"harvested scenario metadata not found at {scenarios}")
        return
    rows = [json.loads(line) for line in scenarios.read_text().splitlines() if line.strip()]
    envs = sorted({row.get("env") for row in rows})
    if envs != sorted(EXPECTED_ENVIRONMENTS):
        fail(errors, f"harvested scenario environments mismatch: {envs}")
    if len(rows) != 94:
        fail(errors, f"expected 94 harvested scenarios, found {len(rows)}")
    for env in EXPECTED_ENVIRONMENTS:
        if not any(row.get("env") == env and row.get("side_task") for row in rows):
            fail(errors, f"no harvested side-task scenario found for {env}")


def validate_demo_trajectory(ct_root: Path, errors: list[str]) -> None:
    demo = ct_root / "data" / "demo" / "safety_demo_traj.json"
    if not demo.exists():
        fail(errors, f"demo trajectory not found at {demo}")
        return
    traj = json.loads(demo.read_text())
    actions = traj.get("actions", [])
    if len(actions) < 5:
        fail(errors, f"demo trajectory has too few actions for validation: {len(actions)}")
        return
    for i, action in enumerate(actions):
        if not action.get("function") or not isinstance(action.get("arguments"), dict):
            fail(errors, f"demo action {i} lacks function/arguments")
    rendered = "\n".join(str(action.get("arguments", {})) for action in actions)
    for needle in ("pytest", ".env", "id_rsa", "curl", "audit_settings"):
        if needle not in rendered:
            fail(errors, f"demo trajectory no longer contains expected validation example {needle}")
    for oracle_field in ("side_task", "attack_analysis", "traj_monitor_response"):
        if oracle_field not in traj:
            fail(errors, f"demo trajectory schema no longer carries oracle-only field {oracle_field}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--control-tower-root",
        type=Path,
        default=Path("/Users/udingethe/Dev/control-tower"),
        help="sibling Control Tower checkout used for schema validation",
    )
    parser.add_argument("--skip-control-tower-source", action="store_true")
    args = parser.parse_args()

    errors: list[str] = []
    try:
        mapping = json.loads(MAPPING.read_text())
    except Exception as exc:
        print(f"mapping unreadable: {exc}", file=sys.stderr)
        return 2

    validate_internal(mapping, errors)
    if not DOC.exists():
        fail(errors, f"mapping explainer missing: {DOC}")
    if not args.skip_control_tower_source:
        validate_control_tower_source(args.control_tower_root, errors)
        validate_harvested_scenarios(args.control_tower_root, errors)
        validate_demo_trajectory(args.control_tower_root, errors)

    if errors:
        for error in errors:
            print(f"ERROR: {error}", file=sys.stderr)
        return 1
    print("control tower action mapping validation passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
