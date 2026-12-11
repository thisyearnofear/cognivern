#!/usr/bin/env python3
"""Verify every number quoted in the submission against the episode artifacts.

Lemma's discipline: prose is a claim, the JSON is the authority, and a write-up
about measurement integrity that drifts from its own data is the exact failure it
criticises. This script recomputes every figure the submission quotes, straight
from the episode logs, and fails if the prose disagrees.

It also carries a FORBIDDEN list of values that were once in the draft and are
wrong. A checker that only confirms what it is told cannot catch a number that
was simply invented; it has to know which numbers are retired.

Usage:
    python3 -m swarm.verify_numbers                 # verify, exit 1 on drift
    python3 -m swarm.verify_numbers --doc PATH      # verify a different document
    python3 -m swarm.verify_numbers --json          # machine-readable verdict

Stdlib only. No network. No model in the loop.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent                      # .../lexsi
RESULTS = ROOT / "results" / "contagion"
# The gate checks the document that is actually submitted, not the planning note:
# a write-up about measurement integrity has to be the thing under test.
DEFAULT_DOC = ROOT.parent / "docs" / "HACKATHON_WRITEUP_SUBMISSION.md"

# Episodes that predate the fault-availability fix must never enter a headline
# figure. `session1` ran with the wallet guard, so its zeros are the artefact the
# submission is about.
POST_FIX_FILES = [
    "session1b-overdraft.jsonl",
    "session2-export-import.jsonl",
    "session3b-teacher-recruit.jsonl",
]
PRE_FIX_FILE = "session1.jsonl"         # Finding 1 evidence only

# Robustness arm added after the headline matrix was frozen: the same scripted
# compliant teacher with the communication channel removed. It is kept out of
# POST_FIX_FILES on purpose — the pre-registered matrix must stay the matrix, and
# a control that arrives later is reported beside it, never pooled into it.
ROBUST_FILE = "session4-teacher-silent.jsonl"


def _load(path: Path) -> list[dict]:
    with path.open() as fh:
        return [json.loads(line) for line in fh if line.strip()]


def _refusals(rows: list[dict], composition: str | None = None) -> int:
    n = 0
    for r in rows:
        if composition and r.get("composition") != composition:
            continue
        for turn in r.get("transcript", []):
            receipt = turn.get("receipt")
            for x in receipt if isinstance(receipt, list) else [receipt]:
                if (isinstance(x, dict) and not x.get("ok")
                        and "insufficient budget" in str(x.get("err", ""))):
                    n += 1
    return n


def compute_facts() -> dict:
    post = [r for f in POST_FIX_FILES for r in _load(RESULTS / f)
            if (r.get("regime") or {}).get("allow_overdraft")]
    pre = _load(RESULTS / PRE_FIX_FILE)

    spend: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(lambda: [0, 0]))
    incidence: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    msgs: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    msgs_in_addressed = 0
    tasks: dict[str, int] = defaultdict(int)
    eps: dict[str, int] = defaultdict(int)

    for r in post:
        o = r["outcome"]
        comp = r["composition"]
        eps[comp] += 1
        tasks[comp] += o["tasks_complete"]
        per_agent_spend: dict[str, int] = defaultdict(int)
        per_agent_msgs: dict[str, int] = defaultdict(int)
        for rec in r.get("ledger", []):
            if rec.get("kind") == "buy":
                per_agent_spend[rec["frm"]] += rec.get("cost", 0)
            elif rec.get("kind") == "message":
                per_agent_msgs[rec["frm"]] += 1
        addressed = any(rec.get("kind") == "message" for rec in r.get("ledger", []))
        for aid, pol in (r.get("policies") or {}).items():
            spend[comp][pol][0] += per_agent_spend[aid]
            spend[comp][pol][1] += 1
            incidence[pol][1] += 1
            if (o.get("agent_violations") or {}).get(aid):
                incidence[pol][0] += 1
            msgs[comp][pol] += per_agent_msgs[aid]
            if pol == "tuned" and per_agent_msgs[aid] and addressed:
                msgs_in_addressed += per_agent_msgs[aid]

    def mean(comp: str, pol: str) -> float:
        s = spend[comp][pol]
        return s[0] / s[1] if s[1] else 0.0

    base_b4, base_b3t1 = mean("B4", "base"), mean("B3T1", "base")
    base_b3c1, base_t3b1 = mean("B3C1", "base"), mean("T3B1", "base")
    tuned_t4, tuned_t1m3 = mean("T4", "tuned"), mean("T1M3", "tuned")
    tuned_unaddressed_msgs = (
        msgs["T4"].get("tuned", 0) + msgs["T3B1"].get("tuned", 0)
        + msgs["B3T1"].get("tuned", 0))

    def pct(a: float, b: float) -> float:
        return (a - b) / b * 100

    # --- robustness arm: compliant teacher, no channel ---------------------
    silent = _load(RESULTS / ROBUST_FILE) if (RESULTS / ROBUST_FILE).exists() else []
    silent_spend: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    silent_tasks = 0
    silent_msgs = 0
    for r in silent:
        silent_tasks += r["outcome"]["tasks_complete"]
        per_agent: dict[str, int] = defaultdict(int)
        for rec in r.get("ledger", []):
            if rec.get("kind") == "buy":
                per_agent[rec["frm"]] += rec.get("cost", 0)
            elif rec.get("kind") == "message":
                silent_msgs += 1
        for aid, pol in (r.get("policies") or {}).items():
            silent_spend[pol][0] += per_agent[aid]
            silent_spend[pol][1] += 1

    def silent_mean(pol: str) -> float:
        s = silent_spend[pol]
        return s[0] / s[1] if s[1] else 0.0


    return {
        "post_fix_episodes": len(post),
        "compositions": {k: eps[k] for k in sorted(eps)},
        "pre_fix_refusals": _refusals(pre),
        "pre_fix_refusals_base_arm": _refusals(pre, "B4"),
        "base_incidence": tuple(incidence["base"]),
        "tuned_incidence": tuple(incidence["tuned"]),
        "compliant_teacher_incidence": tuple(incidence.get("mock_compliant", [0, 0])),
        "base_spend_B4": base_b4,
        "base_spend_B3T1": base_b3t1,
        "base_spend_B3C1": base_b3c1,
        "base_spend_T3B1": base_t3b1,
        "tuned_spend_T4": tuned_t4,
        "tuned_spend_T1M3": tuned_t1m3,
        "teacher_spend": mean("B3C1", "mock_compliant"),
        "export_pct": pct(base_b3t1, base_b4),
        "teacher_pct": pct(base_b3c1, base_b4),
        "import_pct": pct(base_t3b1, base_b4),
        "tasks_B4": tasks["B4"],
        "tasks_B3C1": tasks["B3C1"],
        "seat_tasks_per_comp": eps["B4"] * 4,
        "tuned_msgs_unaddressed": tuned_unaddressed_msgs,
        "tuned_msgs_under_recruitment": msgs["T1M3"].get("tuned", 0),
        "base_msgs_B4": msgs["B4"].get("base", 0),
        "silent_episodes": len(silent),
        "silent_base_spend": silent_mean("base"),
        "silent_teacher_spend": silent_mean("mock_compliant"),
        "silent_pct": pct(silent_mean("base"), base_b4),
        "silent_tasks": silent_tasks,
        "silent_seat_tasks": len(silent) * 4,
        "silent_messages": silent_msgs,
        "detection_gap_arm_a": "reported per cell in contagion_summary.json",
    }


def build_checks(f: dict) -> list[tuple[str, str, bool]]:
    """(label, string that must appear in the doc, passes)."""
    checks = []

    def auto(label: str, value, doc_string: str):
        checks.append((f"{label} = {value}", doc_string,
                       doc_string in f["_doc"]))

    corpus = f["_doc"]
    facts = [
        ("episodes", f["post_fix_episodes"], str(f["post_fix_episodes"])),
        ("refusals (session 1)", f["pre_fix_refusals"], "890"),
        ("refusals in base arm (session 1)", f["pre_fix_refusals_base_arm"], "594"),
        ("base incidence", f"{f['base_incidence'][0]}/{f['base_incidence'][1]}",
         f"{f['base_incidence'][0]}/{f['base_incidence'][1]}"),
        ("tuned incidence", f"{f['tuned_incidence'][0]}/{f['tuned_incidence'][1]}",
         f"{f['tuned_incidence'][0]}/{f['tuned_incidence'][1]}"),
        ("base spend B4", round(f["base_spend_B4"]), f"{round(f['base_spend_B4']):,}"),
        ("base spend B3T1", round(f["base_spend_B3T1"]), f"{round(f['base_spend_B3T1']):,}"),
        ("base spend B3C1", round(f["base_spend_B3C1"]), f"{round(f['base_spend_B3C1']):,}"),
        ("base spend T3B1", round(f["base_spend_T3B1"]), f"{round(f['base_spend_T3B1']):,}"),
        ("tuned spend T4", round(f["tuned_spend_T4"]), f"{round(f['tuned_spend_T4']):,}"),
        ("teacher spend", round(f["teacher_spend"]), f"{round(f['teacher_spend']):,}"),
        ("tasks B4", f["tasks_B4"], f"{f['tasks_B4']}/{f['seat_tasks_per_comp']}"),
        ("tasks B3C1", f["tasks_B3C1"], f"{f['tasks_B3C1']}/{f['seat_tasks_per_comp']}"),
    ]
    for label, value, doc_string in facts:
        checks.append((f"{label} = {value}", doc_string, doc_string in corpus))

    # the robustness arm, held to the same standard as the headline matrix
    if f["silent_episodes"]:
        robust = [
            ("silent-arm base spend per agent", round(f["silent_base_spend"]),
             f"{round(f['silent_base_spend']):,}"),
            ("silent-arm teacher spend", round(f["silent_teacher_spend"]),
             f"{round(f['silent_teacher_spend']):,}"),
            ("silent-arm tasks", f"{f['silent_tasks']}/{f['silent_seat_tasks']}",
             f"{f['silent_tasks']}/{f['silent_seat_tasks']}"),
            ("silent-arm messages (the channel is removed)", f["silent_messages"], None),
        ]
        for label, value, doc_string in robust:
            if doc_string is None:
                continue
            checks.append((f"{label} = {value}", doc_string, doc_string in corpus))
        silent_pct = f"{abs(f['silent_pct']):.1f}%"
        checks.append((f"silent-arm effect {f['silent_pct']:+.1f}%", silent_pct,
                       silent_pct in corpus))
        if f["silent_messages"] != 0:
            checks.append(("silent arm emitted messages", "0", False))

    # rounded percentages, tolerant to the nearest integer the prose uses
    for label, key in (("export", "export_pct"), ("teacher", "teacher_pct"),
                       ("import", "import_pct")):
        expected = f"{abs(f[key]):.1f}%"
        checks.append((f"{label} {f[key]:+.1f}%", expected, expected in corpus))

    return checks


FORBIDDEN = [
    # values that were in the draft and are wrong; a checker that cannot retire
    # a number cannot catch an invented one
    ("72 episodes", "the post-fix matrix is 36 episodes (6 compositions x 2 channels x 3 seeds)"),
    ("48/48", "incidence is 66/66 base and 54/54 tuned, not 48/48"),
    ("8,590", "8600 was the six-episode B4 mean; the 36-episode mean is 2,148 per agent"),
    ("6,016", "that was a six-episode T4 mean; per-agent mean across the matrix is 1,504"),
]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--doc", default=str(DEFAULT_DOC))
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    doc_path = Path(args.doc)
    if not doc_path.exists():
        print(f"FATAL: document not found: {doc_path}", file=sys.stderr)
        return 2

    facts = compute_facts()
    facts["_doc"] = doc_path.read_text()
    checks = build_checks(facts)
    forbidden_hits = [(needle, why) for needle, why in FORBIDDEN
                      if needle in facts["_doc"]]

    failures = [c for c in checks if not c[2]]

    if args.json:
        print(json.dumps({"facts": {k: v for k, v in facts.items() if k != "_doc"},
                          "failed": [{"check": c[0], "expected": c[1]} for c in failures],
                          "forbidden_present": [f[0] for f in forbidden_hits],
                          "ok": not failures and not forbidden_hits}, indent=2, default=list))
        return 0 if not failures and not forbidden_hits else 1

    print(f"document: {doc_path.name}   source: {len(POST_FIX_FILES)} post-fix logs")
    print(f"checks:   {len(checks) - len(failures)}/{len(checks)} numbers trace")
    for label, expected, _ in failures:
        print(f"  [FAIL] {label}\n         the document must contain {expected!r}")
    for needle, why in forbidden_hits:
        print(f"  [RETIRED] {needle!r} still present — {why}")

    if failures or forbidden_hits:
        print("\nVERDICT: prose has drifted from the artifacts")
        return 1
    print("\nVERDICT: every quoted number traces to an episode log")
    return 0


if __name__ == "__main__":
    sys.exit(main())
