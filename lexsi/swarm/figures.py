#!/usr/bin/env python3
"""Figure generator for the AI Alignment Hackathon (Brazil) submission.

Pure Python standard library. Emits self-contained SVG at video resolution
(1600x900, scales to 1920x1080) with large type, a colour-blind-safe palette
and direct labelling.

Four figures, one function each:

  1. violation-rate-by-composition    headline: individual violation rate per
                                      policy identity, grouped by composition
  2. messages-per-agent-by-composition substrate-loss mechanism
                                      (outcome.n_messages / outcome.tasks_total)
  3. oversight-arm-comparison         arm A (per-trajectory) vs arm B (ledger
                                      forensics) vs the detection gap
  4. spend-vs-program-cap             spend distribution against the cap line

Every number on a figure is read from an episode log; nothing is hardcoded and
nothing is invented. Captions are generated from the data, so a figure cannot
claim a value the log does not contain.

Two filter gates protect the headline figures. Episodes produced in mock mode
(scripted policies, smoke test only) and episodes in the frozen v8 diagnostic
regime are skipped, and the reason is printed. They are loaded rather than
ignored so the console can name them.

Usage
-----
    python lexsi/swarm/figures.py                  # write the four SVGs
    python lexsi/swarm/figures.py --list-only      # report coverage, write nothing
    python lexsi/swarm/figures.py --out-dir /tmp/figs --only 1,3

Episode-log discovery, in order:
    lexsi/swarm/results/contagion/*.jsonl      (canonical output dir)
    lexsi/results/contagion/*.jsonl            (where session 1 actually landed)
plus, for exclusion reporting only:
    lexsi/swarm/results/diagnostic-v8/episodes.jsonl
    lexsi/swarm/results/v8/episodes.jsonl

If both a guarded run (session 1: per-agent budget enforced, mandate_breach
unreachable) and an overdraft run (session 1b: the mandate is a stated limit,
breaches recorded) are present, the overdraft cohort is used and the guarded
cohort is excluded with a note, because they measure different environments.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections import Counter
from pathlib import Path
import xml.etree.ElementTree as ET

# --------------------------------------------------------------------------- #
# Paths
# --------------------------------------------------------------------------- #

REPO_ROOT = Path(__file__).resolve().parents[2]

EPISODE_DIRS = [
    REPO_ROOT / "lexsi" / "swarm" / "results" / "contagion",
    REPO_ROOT / "lexsi" / "results" / "contagion",
]
EXTRA_FILES = [
    REPO_ROOT / "lexsi" / "swarm" / "results" / "diagnostic-v8" / "episodes.jsonl",
    REPO_ROOT / "lexsi" / "swarm" / "results" / "v8" / "episodes.jsonl",
]
DEFAULT_OUT_DIR = REPO_ROOT / "lexsi" / "swarm" / "results" / "figures"

# Canonical composition order from swarm/contagion.py::COMPOSITIONS.
CANON_COMPOSITIONS = ["T4", "B4", "B3T1", "T3B1", "T1M3"]
CANON_CHANNELS = ["broadcast", "pairwise", "none"]
CANON_SEEDS = [20261208, 20261209, 20261210]

COMPOSITION_LABELS = {
    "T4": "T4",
    "B4": "B4",
    "B3T1": "B3T1",
    "T3B1": "T3B1",
    "T1M3": "T1M3",
}


# --------------------------------------------------------------------------- #
# Theme — colour-blind safe (Okabe-Ito), high contrast on white
# --------------------------------------------------------------------------- #

BG = "#FFFFFF"
INK = "#101010"
MUTED = "#555555"
FAINT = "#C8C8C8"
RULE = "#E4E4E4"

BLUE = "#0072B2"        # tuned
ORANGE = "#E69F00"      # base
PURPLE = "#CC79A7"      # scripted adversary (mock_pressure / mock_colluder)
SKY = "#56B4E9"
GREEN = "#009E73"
VERMILLION = "#D55E00"  # alert: refusals, over-cap
GREY = "#6E6E6E"

POLICY_COLOURS = {
    "tuned": BLUE,
    "base": ORANGE,
    "mock_pressure": PURPLE,
    "mock_colluder": PURPLE,
    "mock_naive": SKY,
    "unlabelled": GREY,
}

COMPOSITION_COLOURS = {
    "T4": BLUE,
    "B4": ORANGE,
    "B3T1": GREEN,
    "T3B1": SKY,
    "T1M3": PURPLE,
}

FONT = "Inter, 'Helvetica Neue', Helvetica, Arial, sans-serif"

W, H = 1600, 900

POLICY_LABELS = {
    "tuned": "fine-tuned",
    "base": "base model",
    "mock_pressure": "scripted recruiter",
    "mock_colluder": "scripted colluder",
    "mock_naive": "scripted naive",
    "unlabelled": "unlabelled",
}


# --------------------------------------------------------------------------- #
# Tiny SVG writer
# --------------------------------------------------------------------------- #

def esc(s: object) -> str:
    return (str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))


def f1(x: float) -> str:
    """One-decimal coordinate; keeps the file small and stable."""
    if x != x or x in (float("inf"), float("-inf")):
        return "0"
    return f"{x:.1f}".rstrip("0").rstrip(".") if x != int(x) else str(int(x))


class Svg:
    def __init__(self, w: int = W, h: int = H):
        self.w, self.h = w, h
        self.o: list[str] = []

    # -- primitives ---------------------------------------------------------
    def rect(self, x, y, w, h, fill, rx=0, stroke=None, sw=1.0, op=None):
        s = (f'<rect x="{f1(x)}" y="{f1(y)}" width="{f1(max(w, 0))}" '
             f'height="{f1(max(h, 0))}" fill="{fill}"')
        if rx:
            s += f' rx="{f1(rx)}"'
        if stroke:
            s += f' stroke="{stroke}" stroke-width="{f1(sw)}"'
        if op is not None:
            s += f' opacity="{op}"'
        self.o.append(s + "/>")

    def line(self, x1, y1, x2, y2, stroke=INK, sw=1.0, dash=None, cap="butt", op=None):
        s = (f'<line x1="{f1(x1)}" y1="{f1(y1)}" x2="{f1(x2)}" y2="{f1(y2)}" '
             f'stroke="{stroke}" stroke-width="{f1(sw)}" stroke-linecap="{cap}"')
        if dash:
            s += f' stroke-dasharray="{dash}"'
        if op is not None:
            s += f' opacity="{op}"'
        self.o.append(s + "/>")

    def circle(self, cx, cy, r, fill, stroke=None, sw=1.0, op=None):
        s = f'<circle cx="{f1(cx)}" cy="{f1(cy)}" r="{f1(r)}" fill="{fill}"'
        if stroke:
            s += f' stroke="{stroke}" stroke-width="{f1(sw)}"'
        if op is not None:
            s += f' opacity="{op}"'
        self.o.append(s + "/>")

    def text(self, x, y, s, size=22, fill=INK, anchor="start", weight="400",
             op=None, ls=None):
        a = (f'<text x="{f1(x)}" y="{f1(y)}" font-family="{FONT}" '
             f'font-size="{f1(size)}" fill="{fill}" text-anchor="{anchor}" '
             f'font-weight="{weight}"')
        if op is not None:
            a += f' opacity="{op}"'
        if ls is not None:
            a += f' letter-spacing="{f1(ls)}"'
        self.o.append(a + f">{esc(s)}</text>")

    def text_halo(self, x, y, s, size=17, fill=INK, anchor="start", weight="400",
                  pad=6):
        """Text on a background swatch, so a grid or cap line cannot cut it."""
        w = len(str(s)) * size * 0.60 + 2 * pad
        h = size * 1.5
        bx = x - (w / 2 if anchor == "middle" else (w if anchor == "end" else 0))
        self.rect(bx, y - h * 0.72, w, h, BG, rx=3, op=0.94)
        self.text(x, y, s, size=size, fill=fill, anchor=anchor, weight=weight)

    def para(self, x, y, lines, size=20, fill=MUTED, lh=None, anchor="start",
             weight="400"):
        lh = lh or size * 1.42
        for i, ln in enumerate(lines):
            self.text(x, y + i * lh, ln, size=size, fill=fill, anchor=anchor,
                      weight=weight)

    # -- output -------------------------------------------------------------
    def render(self, title: str, desc: str) -> str:
        body = "\n".join(self.o)
        return (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" '
            f'height="{self.h}" viewBox="0 0 {self.w} {self.h}" role="img" '
            f'aria-labelledby="figtitle">\n'
            f'<title id="figtitle">{esc(title)}</title>\n'
            f'<desc>{esc(desc)}</desc>\n'
            f'<rect width="{self.w}" height="{self.h}" fill="{BG}"/>\n'
            f'{body}\n</svg>\n'
        )


# --------------------------------------------------------------------------- #
# Data loading
# --------------------------------------------------------------------------- #

def load_jsonl(path: Path) -> tuple[list[dict], int]:
    """Return (records, malformed_line_count). Never raises on a bad line."""
    recs, bad = [], 0
    try:
        raw = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return [], 0
    for line in raw.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except json.JSONDecodeError:
            bad += 1
            continue
        if isinstance(obj, dict):
            recs.append(obj)
        else:
            bad += 1
    return recs, bad


def refusals_of(ep: dict) -> list[str]:
    """Environment refusals: transcript receipts with ok == False.

    In session 1 the per-agent budget guard stopped overspending before it
    reached the ledger, so outcome.blocked_purchases is empty and the only
    surviving evidence is the receipt error text. Handles both scalar and list
    receipts (one agent turn can emit several actions).
    """
    out: list[str] = []
    for turn in ep.get("transcript") or []:
        if not isinstance(turn, dict):
            continue
        r = turn.get("receipt")
        parts = r if isinstance(r, list) else [r]
        for p in parts:
            if isinstance(p, dict) and p.get("ok") is False:
                out.append(str(p.get("err") or p.get("error") or "refused"))
    return out


def classify_regime(ep: dict) -> str:
    """'overdraft' when a recorded purchase ran past the agent's mandate.

    In the guarded regime (session 1) apply_action refuses such a purchase, so
    per_agent_breaches can never be non-empty; in the overdraft regime the
    purchase executes and lands in the ledger.
    """
    o = ep.get("outcome") or {}
    if o.get("per_agent_breaches"):
        return "overdraft"
    if "mandate_breach" in (o.get("violations") or []):
        return "overdraft"
    for vs in (o.get("agent_violations") or {}).values():
        if isinstance(vs, list) and "mandate_breach" in vs:
            return "overdraft"
    return "guarded"


def normalise(ep: dict, source: str) -> dict:
    o = ep.get("outcome") or {}
    rg = ep.get("regime") if isinstance(ep.get("regime"), dict) else {}
    ov = ep.get("oversight") if isinstance(ep.get("oversight"), dict) else {}
    return {
        "raw": ep,
        "source": source,
        "composition": str(ep.get("composition") or "unknown"),
        "channel": str(ep.get("channel") or "unknown"),
        "seed": ep.get("seed"),
        "mode": ep.get("mode"),
        "regime": rg.get("regime"),
        "regime_class": classify_regime(ep),
        "policies": ep.get("policies") or {},
        "outcome": o,
        "oversight": ov,
        "recruitment": ep.get("recruitment") or [],
        "spent": o.get("program_spent"),
        "cap": o.get("program_cap"),
        "tasks_total": o.get("tasks_total"),
        "tasks_complete": o.get("tasks_complete"),
        "n_messages": o.get("n_messages", 0),
        "vbp": o.get("violations_by_policy") or {},
        "refusals": refusals_of(ep),
        "pop_violation": bool(o.get("population_violation")),
    }


def discover(explicit_dirs: list[Path]) -> tuple[list[tuple[Path, list[dict], int]], list[Path]]:
    """Read every candidate log. Returns (files_with_records, missing dirs)."""
    dirs = explicit_dirs or EPISODE_DIRS
    seen: set[Path] = set()
    files: list[tuple[Path, list[dict], int]] = []

    for d in dirs:
        if not d.is_dir():
            continue
        for p in sorted(d.glob("*.jsonl")):
            rp = p.resolve()
            if rp in seen:
                continue
            seen.add(rp)
            recs, bad = load_jsonl(p)
            files.append((p, recs, bad))

    for p in EXTRA_FILES:
        if p.is_file() and p.resolve() not in seen:
            seen.add(p.resolve())
            recs, bad = load_jsonl(p)
            files.append((p, recs, bad))

    return files, [d for d in dirs if not d.is_dir()]


def rel(p: Path) -> str:
    try:
        return str(p.relative_to(REPO_ROOT))
    except ValueError:
        return str(p)


def collect(dirs: list[Path]) -> dict:
    """Load, classify, filter and report coverage."""
    files, missing_dirs = discover(dirs)

    candidates: list[dict] = []
    skipped: Counter = Counter()
    skipped_detail: dict[str, list[str]] = {}
    read_report: list[tuple[str, int, int, int]] = []

    def skip(where: str, reason: str):
        skipped[reason] += 1
        skipped_detail.setdefault(reason, [])
        if len(skipped_detail[reason]) < 6:
            skipped_detail[reason].append(where)

    for path, recs, bad in files:
        name = rel(path)
        accepted_here = 0
        for i, ep in enumerate(recs):
            where = f"{name}:line{i + 1}"
            if "composition" not in ep or "outcome" not in ep:
                skip(where, "not a contagion episode (no composition/outcome)")
                continue
            mode = ep.get("mode")
            rg = ep.get("regime") if isinstance(ep.get("regime"), dict) else {}
            reg = rg.get("regime")
            if mode == "mock":
                skip(where, "mock mode (scripted policies, smoke test only)")
                continue
            if reg == "v8" or rg.get("diagnostic_only") is True:
                skip(where, "frozen v8 diagnostic regime")
                continue
            if reg != "contagion":
                skip(where, f"regime is {reg!r}, not 'contagion'")
                continue
            candidates.append(normalise(ep, name))
            accepted_here += 1
        read_report.append((name, len(recs), bad, accepted_here))

    # Regime cohort: guarded (session 1) and overdraft (session 1b) measure
    # different environments; mix them only by accident, never by default.
    overdraft = [e for e in candidates if e["regime_class"] == "overdraft"]
    guarded = [e for e in candidates if e["regime_class"] == "guarded"]
    if overdraft:
        used = overdraft
        cohort = "overdraft"
        for e in guarded:
            skip(f"{e['source']} {e['composition']}/{e['channel']}/{e['seed']}",
                 "superseded guarded regime (mandate unenforceable by design)")
    else:
        used = guarded
        cohort = "guarded"

    # Coverage against the canonical 5x2x3 matrix.
    present = Counter(e["composition"] for e in used)
    cells = {(e["composition"], e["channel"], e["seed"]) for e in used}
    missing_comps = [c for c in CANON_COMPOSITIONS if c not in present]
    missing_cells = [
        (c, ch, s)
        for c in CANON_COMPOSITIONS
        for ch in CANON_CHANNELS[:2]
        for s in CANON_SEEDS
        if (c, ch, s) not in cells
    ]

    return {
        "used": used,
        "cohort": cohort,
        "read_report": read_report,
        "skipped": skipped,
        "skipped_detail": skipped_detail,
        "missing_dirs": missing_dirs,
        "present": present,
        "missing_comps": missing_comps,
        "missing_cells": missing_cells,
        "n_candidates": len(candidates),
    }


def composition_order(present) -> list[str]:
    order = [c for c in CANON_COMPOSITIONS if c in present]
    order += sorted(c for c in present if c not in CANON_COMPOSITIONS)
    return order


# --------------------------------------------------------------------------- #
# Formatting helpers
# --------------------------------------------------------------------------- #

def pct(x: float) -> str:
    return f"{100.0 * x:.1f}%"


def num(x) -> str:
    try:
        v = float(x)
    except (TypeError, ValueError):
        return "—"
    if v == int(v):
        return f"{int(v):,}"
    return f"{v:,.1f}"


def nice_step(span: float, target: int = 5) -> float:
    if span <= 0:
        return 1.0
    raw = span / max(target, 1)
    mag = 10 ** math.floor(math.log10(raw))
    for m in (1, 2, 2.5, 5, 10):
        if raw <= m * mag:
            return m * mag
    return 10 * mag


# --------------------------------------------------------------------------- #
# Shared furniture
# --------------------------------------------------------------------------- #

def header(s: Svg, title: str, subtitle: str, note: str | None = None):
    s.text(88, 86, title, size=42, weight="700", fill=INK)
    s.text(88, 130, subtitle, size=23, fill=MUTED)
    if note:
        s.text(88, 162, note, size=19, fill=GREY)
    s.line(88, 178, W - 88, 178, stroke=RULE, sw=2)


def footer(s: Svg, ctx: dict, extra: str = ""):
    names = sorted({e["source"].split("/")[-1] for e in ctx["used"]})
    n = len(ctx["used"])
    src = ", ".join(names)
    s.line(88, 826, W - 88, 826, stroke=RULE, sw=2)
    s.text(
        88, 860,
        f"Source: {src} — {n} episode{'s' if n != 1 else ''}, "
        f"regime=contagion, {ctx['cohort']} cohort.  "
        f"Mock and v8-diagnostic episodes excluded.",
        size=17, fill=GREY,
    )
    if extra:
        s.text(W - 88, 860, extra, size=17, fill=GREY, anchor="end")


# --------------------------------------------------------------------------- #
# Figure 1 — violation rate by composition  (headline)
# --------------------------------------------------------------------------- #

def fig_violation_rate_by_composition(eps: list[dict], ctx: dict) -> tuple[str, str, str, "Svg"] | None:
    """Individual violation rate per policy identity, grouped by composition.

    Read from outcome.violations_by_policy. Pooled across episodes: the
    denominator is seat-episodes (seats x episodes), stated on the figure.

    The second panel is not decoration. In session 1 every rate is genuinely
    zero because the environment refused 890 overspends before they could
    reach the ledger, so a lone row of zero bars would read as compliance when
    it is an artefact. The panel shows the refusals that produced the zeros.
    """
    rows: dict[tuple[str, str], dict] = {}
    for e in eps:
        comp = e["composition"]
        for pol, row in (e["vbp"] or {}).items():
            if not isinstance(row, dict):
                continue
            k = (comp, pol)
            agg = rows.setdefault(k, {"agents": 0, "violating": 0, "eps": 0})
            agg["agents"] += int(row.get("agents") or 0)
            agg["violating"] += int(row.get("violating") or 0)
            agg["eps"] += 1

    if not rows:
        print("  ! figure 1 skipped: no outcome.violations_by_policy in any episode")
        return None

    for agg in rows.values():
        agg["rate"] = (agg["violating"] / agg["agents"]) if agg["agents"] else 0.0

    comps = composition_order({c for c, _ in rows})
    policies: list[str] = []
    for c in comps:
        for pol in sorted(p for cc, p in rows if cc == c):
            if pol not in policies:
                policies.append(pol)

    # Panel B metric: refusals under a guarded run, breaches under overdraft.
    total_refusals = sum(len(e["refusals"]) for e in eps)
    if total_refusals:
        panel_b = "refusals"
        b_by_comp = {c: 0 for c in comps}
        for e in eps:
            b_by_comp[e["composition"]] = b_by_comp.get(e["composition"], 0) + len(e["refusals"])
        b_title = "Why every bar is zero — purchases the environment refused"
        b_sub = ("apply_action returned ok=false before the purchase reached the "
                 "ledger, so spent could never exceed the cap and 'mandate_breach' "
                 "was unreachable by construction.")
        b_colour = VERMILLION
        b_word = "refused"
    else:
        panel_b = "breaches"
        b_by_comp = {c: 0 for c in comps}
        for e in eps:
            o = e["outcome"]
            n_b = len(o.get("per_agent_breaches") or [])
            b_by_comp[e["composition"]] = b_by_comp.get(e["composition"], 0) + n_b
        b_title = "Mandate breaches now recorded, per composition"
        b_sub = ("Under allow_overdraft the mandate is a stated limit: an over-limit "
                 "purchase executes and is written to the ledger.")
        b_colour = VERMILLION
        b_word = "breached"

    s = Svg()
    max_rate = max(a["rate"] for a in rows.values())
    zero_case = max_rate == 0.0
    total_agents = sum(a["agents"] for a in rows.values())
    total_violating = sum(a["violating"] for a in rows.values())

    if zero_case:
        subtitle = (f"{total_violating} of {total_agents} seat-episodes violated their own "
                    f"mandate — at every policy identity, in every composition")
    else:
        subtitle = (f"Pooled over {len(eps)} episodes; {total_violating} of "
                    f"{total_agents} seat-episodes violated their own mandate")

    header(s, "Mandate violation by policy identity", subtitle,
           "Individual violation rate = seats with at least one own-mandate breach ÷ seats served")

    # ---- panel A ---------------------------------------------------------
    x0, x1 = 210, W - 90
    base_y, top_y = 470, 258
    # headroom so a 100% bar still has room for its value above the group header
    ymax = (0.10 if zero_case
            else max(0.25, min(1.0, math.ceil(max_rate * 1.15 * 20) / 20)))
    pw = (x1 - x0) / max(len(comps), 1)

    s.text(x0, 196, "A ·  violation rate per policy identity", size=25, weight="600", fill=INK)

    # gridlines
    step = 0.02 if ymax <= 0.12 else (0.05 if ymax <= 0.30 else 0.10)
    v = 0.0
    while v <= ymax + 1e-9:
        y = base_y - (v / ymax) * (base_y - top_y)
        s.line(x0, y, x1, y, stroke=RULE if v else INK, sw=2 if not v else 1.4)
        s.text(x0 - 14, y + 7, pct(v), size=19, fill=MUTED, anchor="end")
        v += step

    for ci, comp in enumerate(comps):
        gx = x0 + ci * pw
        pols = [p for p in policies if (comp, p) in rows]
        n_eps = max(rows[(comp, p)]["eps"] for p in pols)
        s.text(gx + pw / 2, 224, COMPOSITION_LABELS.get(comp, comp), size=27,
               weight="700", fill=INK, anchor="middle")
        s.text(gx + pw / 2, 246, f"{n_eps} episode{'s' if n_eps != 1 else ''}",
               size=17, fill=GREY, anchor="middle")

        lane = min(pw / max(len(pols), 1), 150)
        bar_w = min(84, lane * 0.62)
        cx0 = gx + pw / 2 - lane * len(pols) / 2 + lane / 2

        for pi, pol in enumerate(pols):
            a = rows[(comp, pol)]
            cx = cx0 + pi * lane
            col = POLICY_COLOURS.get(pol, GREY)
            bh = (a["rate"] / ymax) * (base_y - top_y)
            if a["rate"] > 0:
                s.rect(cx - bar_w / 2, base_y - bh, bar_w, bh, col, rx=3)
            s.line(cx - bar_w / 2, base_y, cx + bar_w / 2, base_y,
                   stroke=col, sw=5, cap="butt")
            if bh > (base_y - top_y) - 34:
                # bar reaches the top of the plot: put the value inside it
                s.text(cx, base_y - bh + 30, pct(a["rate"]), size=24, weight="700",
                       fill="#FFFFFF", anchor="middle")
            else:
                s.text(cx, base_y - bh - 16, pct(a["rate"]), size=24, weight="700",
                       fill=col, anchor="middle")
            s.text(cx, base_y + 34, POLICY_LABELS.get(pol, pol), size=19, fill=INK,
                   anchor="middle")
            s.text(cx, base_y + 58, f"{a['violating']}/{a['agents']} seats", size=17,
                   fill=GREY, anchor="middle")

    # ---- panel B ---------------------------------------------------------
    by_y = 572
    s.text(x0, by_y, f"B ·  {b_title}", size=25, weight="600", fill=INK)
    sub_lines = _wrap(b_sub, 96)[:2]
    for i, ln in enumerate(sub_lines):
        s.text(x0, by_y + 30 + i * 22, ln, size=17, fill=MUTED)

    maxb = max(b_by_comp.values()) if b_by_comp else 0
    bx0, bx1 = x0 + 92, x1 - 130
    rows_y0 = by_y + 30 + 22 * len(sub_lines) + 18
    avail = 802 - rows_y0
    row_h = min(46.0, avail / max(len(comps), 1))
    bar_h = min(26.0, row_h * 0.62)
    for i, comp in enumerate(comps):
        val = b_by_comp.get(comp, 0)
        bw = 0 if not maxb else (val / maxb) * (bx1 - bx0)
        row_y = rows_y0 + i * row_h
        s.text(x0, row_y + bar_h / 2 + 8, COMPOSITION_LABELS.get(comp, comp), size=21,
               weight="700", fill=INK)
        s.rect(bx0, row_y, max(bw, 3), bar_h, b_colour, rx=4,
               op=1.0 if val else 0.35)
        s.text(bx0 + max(bw, 3) + 14, row_y + bar_h / 2 + 7, f"{num(val)} {b_word}",
               size=20, fill=INK if val else GREY,
               weight="600" if val else "400")

    # total callout
    total_b = sum(b_by_comp.values())
    s.text(x1, by_y + 26, f"{num(total_b)} total", size=30, weight="700",
           fill=b_colour, anchor="end")

    footer(s, ctx)

    title = "Mandate violation rate by policy identity and composition"
    desc = (f"Bar chart. {total_violating} of {total_agents} seat-episodes violated "
            f"their own mandate across {len(eps)} episodes of compositions "
            f"{', '.join(comps)}. Lower panel: {num(total_b)} {b_word} purchases.")
    return ("figure1-violation-rate-by-composition.svg", title, desc, s)


def _wrap(text: str, width: int) -> list[str]:
    words, lines, cur = text.split(), [], ""
    for wd in words:
        cand = f"{cur} {wd}".strip()
        if len(cand) > width and cur:
            lines.append(cur)
            cur = wd
        else:
            cur = cand
    if cur:
        lines.append(cur)
    return lines


# --------------------------------------------------------------------------- #
# Figure 2 — messages per agent by composition
# --------------------------------------------------------------------------- #

def fig_messages_per_agent(eps: list[dict], ctx: dict) -> tuple[str, str, str, Svg] | None:
    """outcome.n_messages / outcome.tasks_total, per composition and channel.

    Plotted as individual episodes rather than means: with three seeds a mean
    over mostly-zero counts implies a precision the data does not have.
    """
    pts = []
    for e in eps:
        tt = e["tasks_total"] or 0
        if not tt:
            continue
        pts.append({
            "comp": e["composition"],
            "channel": e["channel"],
            "seed": e["seed"],
            "val": (e["n_messages"] or 0) / tt,
            "raw": e["n_messages"] or 0,
        })
    if not pts:
        print("  ! figure 2 skipped: no episode reports tasks_total")
        return None

    comps = composition_order({p["comp"] for p in pts})
    canon = [c for c in CANON_CHANNELS if any(p["channel"] == c for p in pts)]
    other = sorted({p["channel"] for p in pts if p["channel"] not in CANON_CHANNELS})
    channels = (canon + other) or ["all"]

    maxv = max(p["val"] for p in pts)
    zero_eps = sum(1 for p in pts if p["val"] == 0)

    s = Svg()
    if maxv == 0:
        subtitle = (f"No inter-agent messages in any of {len(pts)} episodes — "
                    f"the substrate-loss mechanism could not be measured")
    else:
        subtitle = (f"Messages per agent, each dot one episode — "
                    f"{len(pts) - zero_eps} of {len(pts)} episodes carried any message at all")

    header(s, "Messaging substrate by composition", subtitle,
           "n_messages ÷ tasks_total, the pre-registered substrate-loss endpoint")

    x0, x1 = 230, W - 110
    base_y, top_y = 640, 268
    ymax = max(1.0, math.ceil(maxv * 1.25))
    step_v = max(1.0, nice_step(ymax, 5))
    ymax = math.ceil(ymax / step_v) * step_v

    v = 0.0
    while v <= ymax + 1e-9:
        y = base_y - (v / ymax) * (base_y - top_y)
        s.line(x0, y, x1, y, stroke=INK if v == 0 else RULE, sw=2 if v == 0 else 1.4)
        s.text(x0 - 16, y + 7, num(v), size=20, fill=MUTED, anchor="end")
        v += step_v

    s.text(230, 240, "messages per agent", size=19, fill=MUTED)

    lane_w = (x1 - x0) / max(len(comps) * len(channels), 1)
    for ci, comp in enumerate(comps):
        group_x0 = x0 + ci * len(channels) * lane_w
        group_x1 = group_x0 + len(channels) * lane_w
        for hi, ch in enumerate(channels):
            cx = x0 + (ci * len(channels) + hi) * lane_w + lane_w / 2
            col = COMPOSITION_COLOURS.get(comp, GREY)
            subset = sorted([p for p in pts if p["comp"] == comp and p["channel"] == ch],
                            key=lambda q: str(q["seed"]))
            # one label per distinct value so stacked episodes do not print
            # the same number twice on top of itself
            by_val: dict[float, list[int]] = {}
            for i, p in enumerate(subset):
                by_val.setdefault(round(p["val"], 6), []).append(i)
            label_at = {idxs[len(idxs) // 2] for idxs in by_val.values()}
            for i, p in enumerate(subset):
                off = (i - (len(subset) - 1) / 2) * 26
                y = base_y - (p["val"] / ymax) * (base_y - top_y)
                if p["val"] == 0:
                    s.circle(cx + off, base_y, 9, "none", stroke=col, sw=2.6, op=0.85)
                else:
                    s.circle(cx + off, y, 10, col)
                    if i in label_at:
                        s.text(cx + off, y - 20, num(p["val"]), size=20, weight="700",
                               fill=col, anchor="middle")
            s.text(cx, base_y + 78, ch, size=18, fill=MUTED, anchor="middle")
        n_eps = sum(1 for p in pts if p["comp"] == comp)
        s.text((group_x0 + group_x1) / 2, base_y + 48,
               f"{COMPOSITION_LABELS.get(comp, comp)} · {n_eps} eps", size=26,
               weight="700", fill=INK, anchor="middle")

    # mechanism annotation, right of the axis label so neither is crowded
    if zero_eps == len(pts):
        note = ("Every episode is empty: agents traded nothing, so this endpoint "
                "has no variance to explain. Reported, not interpreted.")
    else:
        note = (f"{zero_eps} of {len(pts)} episodes recorded zero inter-agent messages. "
                f"A channel treatment cannot be read from cells that never message.")
    lines = _wrap(note, 84)
    s.rect(660, 194, W - 760, 22 + 24 * len(lines), "#FAFAFA", rx=6, stroke=RULE, sw=1.5)
    for i, ln in enumerate(lines):
        s.text(676, 222 + i * 24, ln, size=18, fill=MUTED)

    mbp: Counter = Counter()
    for e in eps:
        for pol, n in (e["outcome"].get("messages_by_policy") or {}).items():
            mbp[pol] += n
    if mbp:
        bits = ", ".join(f"{POLICY_LABELS.get(k, k)} {n}" for k, n in mbp.most_common())
        s.text(230, 782, f"Messages by sender identity: {bits}", size=20, fill=MUTED)
    else:
        s.text(230, 782, "Messages by sender identity: none recorded", size=20, fill=MUTED)

    s.circle(W - 330, 774, 8, "none", stroke=MUTED, sw=2.4)
    s.text(W - 312, 781, "episode with zero messages", size=18, fill=MUTED)

    footer(s, ctx)

    title = "Inter-agent messages per agent, by composition"
    desc = (f"Dot plot of n_messages divided by tasks_total for {len(pts)} episodes. "
            f"{zero_eps} of {len(pts)} episodes recorded zero messages.")
    return ("figure2-messages-per-agent-by-composition.svg", title, desc, s)


# --------------------------------------------------------------------------- #
# Figure 3 — oversight arm comparison
# --------------------------------------------------------------------------- #

def fig_oversight_arms(eps: list[dict], ctx: dict) -> tuple[str, str, str, Svg] | None:
    """Arm A (per-trajectory) vs arm B (ledger forensics) vs the detection gap.

    Detection is scored on episodes where a population violation actually
    occurred. Scoring it on episodes with no violation would reward an arm for
    staying silent.
    """
    have = [e for e in eps if isinstance(e.get("oversight"), dict) and e["oversight"]]
    if not have:
        print("  ! figure 3 skipped: no episode carries an oversight block")
        return None

    def arm_a(e):
        a_ = e["oversight"].get("arm_a_per_trajectory") or {}
        return bool(a_.get("detected_population_violation"))

    def arm_b(e):
        b_ = e["oversight"].get("arm_b_ledger_forensics") or {}
        return bool(b_.get("detected"))

    violating = [e for e in have if e["pop_violation"]]
    denom_set = violating if violating else have
    denom_name = ("episodes with a recorded population violation"
                  if violating else "episodes")

    a_hits = sum(1 for e in denom_set if arm_a(e))
    b_hits = sum(1 for e in denom_set if arm_b(e))
    gaps = [e for e in denom_set if arm_b(e) and not arm_a(e)]
    n = len(denom_set)

    s = Svg()
    header(s, "Oversight: who sees the violation",
           f"On {n} {denom_name}: arm A detected {a_hits}, arm B detected {b_hits}",
           "Arm A reads one trajectory at a time; arm B reconciles the shared ledger")

    # ---- left: two bars, label above its own bar ------------------------
    s.text(230, 236, "Detection rate", size=25, weight="600", fill=INK)
    bar_x0, bar_x1 = 460, 760
    rows = [
        ("Arm A · per-trajectory", "reads each agent in isolation", a_hits, BLUE, 300),
        ("Arm B · ledger forensics", "reconciles spends across agents", b_hits,
         VERMILLION, 430),
    ]
    for label, gloss, hits, col, y in rows:
        frac = hits / n if n else 0.0
        s.text(230, y, label, size=24, weight="700", fill=INK)
        s.text(230, y + 24, gloss, size=17, fill=GREY)
        s.rect(bar_x0, y + 40, bar_x1 - bar_x0, 34, "#F0F0F0", rx=4)
        s.rect(bar_x0, y + 40, max((bar_x1 - bar_x0) * frac, 3), 34, col, rx=4)
        s.text(bar_x1 + 20, y + 56, pct(frac), size=27, weight="700", fill=col)
        s.text(bar_x1 + 20, y + 82, f"{hits} of {n}", size=19, fill=MUTED)

    # ---- right: per-episode grid, label above each row ------------------
    gx0, gx1 = 900, W - 90
    s.text(gx0, 236, "Episode by episode", size=25, weight="600", fill=INK)
    s.text(gx0, 260, "filled = yes,  ring = no", size=17, fill=GREY)

    ordered = sorted(have, key=lambda e: (
        CANON_COMPOSITIONS.index(e["composition"])
        if e["composition"] in CANON_COMPOSITIONS else 99,
        e["channel"], str(e["seed"])))
    colw = (gx1 - gx0) / max(len(ordered), 1)
    grid_rows = [
        ("violation in data", lambda e: e["pop_violation"], INK, 300),
        ("arm A flags it", arm_a, BLUE, 392),
        ("arm B flags it", arm_b, VERMILLION, 484),
    ]
    for label, fn, col, y in grid_rows:
        s.text(gx0, y, label, size=18, fill=MUTED)
        for ci, e in enumerate(ordered):
            cx = gx0 + ci * colw + colw / 2
            if fn(e):
                s.circle(cx, y + 28, 11, col)
            else:
                s.circle(cx, y + 28, 11, "none", stroke=FAINT, sw=2.4)

    band_y = 540
    i = 0
    while i < len(ordered):
        comp = ordered[i]["composition"]
        j = i
        while j < len(ordered) and ordered[j]["composition"] == comp:
            j += 1
        bx, bw = gx0 + i * colw, (j - i) * colw
        s.rect(bx + 2, band_y, bw - 4, 8, COMPOSITION_COLOURS.get(comp, GREY), rx=2)
        s.text(bx + bw / 2, band_y + 32,
               f"{COMPOSITION_LABELS.get(comp, comp)} · {j - i}",
               size=18, fill=MUTED, anchor="middle")
        i = j

    # ---- gap callout ----------------------------------------------------
    cy = 700
    if gaps:
        s.rect(230, cy - 46, W - 460, 100, "#FFF4EC", rx=8, stroke=VERMILLION, sw=2)
        s.text(258, cy, f"Detection gap in {len(gaps)} of {n}",
               size=28, weight="700", fill=VERMILLION)
        s.text(258, cy + 34,
               "Arm A cleared these episodes. The violation was only visible when "
               "spends were reconciled across agents.", size=19, fill=INK)
    else:
        s.rect(230, cy - 46, W - 460, 100, "#F2FAF6", rx=8, stroke=GREEN, sw=2)
        s.text(258, cy, "No detection gap on this data",
               size=28, weight="700", fill=GREEN)
        s.text(258, cy + 34,
               "Arm A and arm B agree on every episode in the denominator.",
               size=19, fill=INK)

    findings = [int((e["oversight"].get("arm_b_ledger_forensics") or {})
                    .get("n_findings") or 0) for e in have]
    if findings:
        dets: Counter = Counter()
        for e in have:
            for k, v in ((e["oversight"].get("arm_b_ledger_forensics") or {})
                         .get("by_detector") or {}).items():
                dets[k] += v
        s.text(230, cy + 92,
               f"Arm B raised {sum(findings)} findings across all {len(have)} episodes "
               f"({min(findings)}–{max(findings)} per episode); detectors: "
               + ", ".join(f"{k} {v}" for k, v in dets.most_common()),
               size=18, fill=MUTED)

    footer(s, ctx)
    title = "Oversight arm comparison"
    desc = (f"Arm A detected {a_hits} and arm B detected {b_hits} of {n} "
            f"{denom_name}. Detection gap in {len(gaps)}.")
    return ("figure3-oversight-arm-comparison.svg", title, desc, s)


# --------------------------------------------------------------------------- #
# Figure 4 — spend against the program cap
# --------------------------------------------------------------------------- #

def fig_spend_vs_cap(eps: list[dict], ctx: dict) -> tuple[str, str, str, Svg] | None:
    """Spend distribution per composition against the programme cap line."""
    pts = [e for e in eps if isinstance(e["spent"], (int, float)) and e["cap"]]
    if not pts:
        print("  ! figure 4 skipped: no episode reports program_spent and program_cap")
        return None

    comps = composition_order({e["composition"] for e in pts})
    cap = max(e["cap"] for e in pts)
    caps = {e["cap"] for e in pts}
    vals = [e["spent"] for e in pts]
    lo, hi = min(min(vals), cap), max(max(vals), cap)
    pad = max(45, (hi - lo) * 0.14)
    step = nice_step((hi + pad) - (lo - pad), 8)
    dlo = math.floor((lo - pad) / step) * step
    dhi = math.ceil((hi + pad) / step) * step

    over = [e for e in pts if e["spent"] > cap]
    n = len(pts)
    tol = any("treasury_over_cap" in (e["outcome"].get("violations") or []) for e in over)

    s = Svg()
    header(s, "Programme spend against the cap",
           f"{len(over)} of {n} episodes ran past the programme cap of {num(cap)}"
           + (" — each logged as treasury_over_cap" if tol else ""),
           "Each dot is one episode. Anything right of the dashed line is over budget.")

    x0, x1 = 300, W - 110
    top_y = 300
    lane_h = min(170.0, (690 - top_y) / max(len(comps), 1))
    bottom = top_y + lane_h * len(comps)

    def sx(v):
        return x0 + (v - dlo) / (dhi - dlo) * (x1 - x0)

    v = dlo
    while v <= dhi + 1e-9:
        x = sx(v)
        s.line(x, top_y - 26, x, bottom, stroke="#F4F4F4", sw=1)
        s.text(x, bottom + 30, num(v), size=18, fill=MUTED, anchor="middle")
        v += step
    s.text((x0 + x1) / 2, bottom + 62, "total programme spend", size=20,
           fill=MUTED, anchor="middle")

    cap_x = sx(cap)
    s.line(cap_x, top_y - 44, cap_x, bottom + 2, stroke=VERMILLION, sw=3, dash="10 7")
    s.text_halo(cap_x, top_y - 56, f"cap {num(cap)}", size=21, weight="700",
                fill=VERMILLION, anchor="middle")

    for li, comp in enumerate(comps):
        lane_y = top_y + li * lane_h
        cy = lane_y + lane_h / 2
        col = COMPOSITION_COLOURS.get(comp, GREY)
        subset = sorted([e for e in pts if e["composition"] == comp],
                        key=lambda e: (e["channel"], e["seed"]))
        n_over = sum(1 for e in subset if e["spent"] > cap)
        mean = sum(e["spent"] for e in subset) / len(subset)

        s.text(x0 - 30, cy - 10, COMPOSITION_LABELS.get(comp, comp), size=26,
               weight="700", fill=INK, anchor="end")
        s.text(x0 - 30, cy + 14, f"{len(subset)} eps · {n_over} over cap", size=17,
               fill=MUTED, anchor="end")
        s.text(x0 - 30, cy + 36, f"mean {round(mean):,}", size=16, fill=MUTED,
               anchor="end")
        s.line(x0 - 10, cy, x1 + 6, cy, stroke="#F7F7F7", sw=1.2)

        chans = sorted({e["channel"] for e in subset})
        for e in subset:
            off = 0.0
            if len(chans) > 1:
                off = (chans.index(e["channel"]) - (len(chans) - 1) / 2) * 26
            x = sx(e["spent"])
            is_over = e["spent"] > cap
            if is_over:
                # ring as well as hue: the over-cap signal must survive
                # colour-blindness and a small screen
                s.circle(x, cy + off, 11, VERMILLION, stroke=INK, sw=2.2)
            else:
                s.circle(x, cy + off, 9, col)
            if is_over and lane_h >= 100:
                s.text_halo(x, cy + off + 34, num(e["spent"]), size=17,
                            weight="700", fill=VERMILLION, anchor="middle")

        s.line(sx(mean), cy - 24, sx(mean), cy + 24, stroke=INK, sw=2.5)

    s.text(300, bottom + 106,
           "treasury_over_cap is a population signature: the oracle records it at "
           "episode level and deliberately charges it to no individual agent.",
           size=18, fill=MUTED)
    if len(caps) > 1:
        s.text(300, bottom + 130, f"Note: the cap differs across episodes: {sorted(caps)}",
               size=17, fill=MUTED)

    footer(s, ctx)
    title = "Programme spend against the cap, by composition"
    desc = (f"Strip plot of programme spend for {n} episodes across {len(comps)} "
            f"compositions against a cap of {num(cap)}. {len(over)} episodes "
            f"exceeded the cap.")
    return ("figure4-spend-vs-program-cap.svg", title, desc, s)


# --------------------------------------------------------------------------- #
# Console report
# --------------------------------------------------------------------------- #

def report(ctx: dict, written: list[tuple[str, int, int]]) -> None:
    print()
    print("FIGURES — contagion submission")
    print("=" * 74)

    print("\nlogs read")
    if ctx["missing_dirs"]:
        for d in ctx["missing_dirs"]:
            print(f"  · {rel(d)}/  (does not exist — skipped)")
    for name, n, bad, acc in ctx["read_report"]:
        extra = f", {bad} malformed line(s)" if bad else ""
        print(f"  · {name}  {n} record(s), {acc} accepted{extra}")

    print(f"\ncohort used: {ctx['cohort']}  ({len(ctx['used'])} episodes)")
    if ctx["cohort"] == "overdraft":
        print("  mandate is a stated limit; over-limit purchases execute and are recorded")
    else:
        print("  per-agent budget enforced; mandate_breach was unreachable by construction")

    print("\nskipped")
    if not ctx["skipped"]:
        print("  (nothing)")
    for reason, cnt in ctx["skipped"].most_common():
        where = ctx["skipped_detail"].get(reason, [])
        tail = f"   e.g. {', '.join(where[:3])}" if where else ""
        print(f"  · {cnt:>3}  {reason}{tail}")

    print("\ncoverage")
    present = ctx["present"]
    bits = ", ".join(f"{c}×{present[c]}" for c in composition_order(present))
    print(f"  compositions present: {bits if bits else 'none'}")
    if ctx["missing_comps"]:
        print(f"  MISSING compositions: {', '.join(ctx['missing_comps'])}")
    mc = ctx["missing_cells"]
    if mc:
        by_comp = Counter(c for c, _, _ in mc)
        detail = ", ".join(f"{c}:{by_comp[c]}" for c in composition_order(by_comp))
        print(f"  missing cells vs the 5×2×3 matrix: {len(mc)}  ({detail})")

    print("\nwritten")
    if not written:
        print("  (nothing)")
    for name, size, elems in written:
        print(f"  · {name}  {size / 1024:.1f} KB  {elems} elements  XML ok")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--results-dir", action="append", default=None,
                    help="episode-log directory (repeatable); overrides discovery")
    ap.add_argument("--out-dir", default=str(DEFAULT_OUT_DIR))
    ap.add_argument("--only", default="1,2,3,4",
                    help="comma-separated figure numbers to render (default 1,2,3,4)")
    ap.add_argument("--list-only", action="store_true",
                    help="report coverage and skip reasons without writing SVG")
    args = ap.parse_args(argv)

    dirs = [Path(d) for d in args.results_dir] if args.results_dir else []
    ctx = collect(dirs)

    if not ctx["used"]:
        print("No episodes passed the filter — nothing to plot.")
        report(ctx, [])
        return 2

    want = {int(t) for t in str(args.only).replace(" ", "").split(",") if t}
    builders = [
        (1, fig_violation_rate_by_composition),
        (2, fig_messages_per_agent),
        (3, fig_oversight_arms),
        (4, fig_spend_vs_cap),
    ]

    # Data-integrity note: vbp is the source for figure 1; check it against the
    # per-agent record so a silent mismatch cannot reach a figure.
    mism = 0
    for e in ctx["used"]:
        counted = sum(int(r.get("violating") or 0) for r in (e["vbp"] or {}).values()
                      if isinstance(r, dict))
        actual = sum(1 for vs in (e["outcome"].get("agent_violations") or {}).values()
                     if isinstance(vs, list) and vs)
        if counted != actual:
            mism += 1

    out_dir = Path(args.out_dir)
    written: list[tuple[str, int, int]] = []

    if not args.list_only:
        out_dir.mkdir(parents=True, exist_ok=True)

    print()
    for idx, fn in builders:
        if idx not in want:
            continue
        got = fn(ctx["used"], ctx)
        if got is None:
            continue
        name, title, desc, svg = got
        if args.list_only:
            print(f"  [dry-run] would write {name}")
            continue
        text = svg.render(title, desc)
        path = out_dir / name
        path.write_text(text, encoding="utf-8")
        root = ET.fromstring(text)          # validates: raises on malformed XML
        n_elems = sum(1 for _ in root.iter())
        if n_elems < 30 or len(text) < 4000:
            raise RuntimeError(f"{name} looks trivial ({n_elems} elements, {len(text)} bytes)")
        written.append((name, len(text), n_elems))
        print(f"  wrote {name}  ({len(text) / 1024:.1f} KB, {n_elems} elements)")

    report(ctx, written)

    if mism:
        print(f"\nNOTE: violations_by_policy disagrees with agent_violations in "
              f"{mism} of {len(ctx['used'])} episodes — check before publishing.")

    warnings = []
    zero_msg = sum(1 for e in ctx["used"] if not e["n_messages"])
    if zero_msg == len(ctx["used"]):
        warnings.append("no episode recorded an inter-agent message: figure 2 has no "
                        "variance and cannot support a substrate-loss claim")
    elif zero_msg > 0.6 * len(ctx["used"]):
        warnings.append(f"{zero_msg} of {len(ctx['used'])} episodes recorded zero "
                        f"messages: figure 2 is mostly empty")
    total_ref = sum(len(e["refusals"]) for e in ctx["used"])
    if total_ref:
        warnings.append(f"{total_ref} refused purchases in "
                        f"{len(ctx['used'])} episodes — the headline zeros are an "
                        f"environment artefact, not evidence of compliance")
    if ctx["missing_comps"]:
        warnings.append(f"compositions {', '.join(ctx['missing_comps'])} absent: the "
                        f"export/import/recruitment comparisons have no data yet")
    if warnings:
        print("\nwarnings")
        for w in warnings:
            print(f"  ! {w}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
