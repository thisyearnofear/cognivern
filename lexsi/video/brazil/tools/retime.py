#!/usr/bin/env python3
"""Build the film's timeline: index.html plus the caption track.

One command turns ten recorded voice files into a cut that syncs to them:

    python3 tools/retime.py               # real recordings in assets/voice/
    python3 tools/retime.py --estimate    # no audio: words / wpm

What it writes:

* `index.html` — scene hosts, one `<audio>` per beat **only where a recording
  exists** (a beat without audio is silent, not a robot stand-in), and the
  sound-effect hits that mark a number landing.
* `compositions/captions.html` — one caption group per phrase, timed inside its
  beat. Captions are the film's text layer: they carry the words on screen whether
  or not the viewer has sound, and they are what makes the silent preview legible.

Everything else — frames, plates, fonts — is hand-authored. This script owns
timing and nothing else, so no timestamp in the film is typed by hand.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
BEATS = ROOT / "beats.json"
VOICE = ROOT / "assets" / "voice"
CAPTIONS = ROOT / "compositions" / "captions.html"


def duration(path: Path) -> float | None:
    if not path.exists():
        return None
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "default=nw=1:nk=1", str(path)],
            capture_output=True, text=True, check=True, timeout=60,
        ).stdout.strip()
        return round(float(out), 3)
    except Exception:
        return None


def words(text: str) -> list[str]:
    return re.findall(r"[A-Za-z0-9$%']+", text)


def phrases(text: str, lo: int = 3, hi: int = 11) -> list[str]:
    """Split a beat into caption-sized phrases: sentence first, then commas."""
    chunks = [c.strip() for c in re.split(r"(?<=[.!?:;])\s+", text) if c.strip()]
    out: list[str] = []
    for c in chunks:
        if len(words(c)) > hi and "," in c:
            parts = [p.strip() for p in re.split(r"(?<=,)\s+", c) if p.strip()]
            out.extend(parts)
        else:
            out.append(c)
    # fold stubs forward so a caption never flashes for one word
    merged: list[str] = []
    for c in out:
        if merged and len(words(c)) < lo:
            merged[-1] = merged[-1].rstrip() + " " + c
        else:
            merged.append(c)
    return merged


def plan(cfg: dict, estimate_only: bool) -> tuple[list[dict], float]:
    wpm = cfg.get("target_wpm", 159)
    lead = cfg.get("lead_pause", 0.25)
    tail = cfg.get("tail_pause", 0.55)
    t = 0.0
    cut = []
    for beat in cfg["beats"]:
        voice_path = ROOT / beat["voice"]
        spoken = None if estimate_only else duration(voice_path)
        estimated = len(words(beat["text"])) / wpm * 60.0
        spoken = spoken if spoken else estimated
        start = round(t, 3)
        scene_len = round(spoken + lead + tail, 3)
        cut.append({
            "id": beat["id"],
            "src": beat["src"],
            "voice": beat["voice"],
            "has_voice": voice_path.exists() and not estimate_only,
            "words": len(words(beat["text"])),
            "spoken": round(spoken, 3),
            "estimated": round(estimated, 3),
            "start": start,
            "audio_start": round(start + lead, 3),
            "duration": scene_len,
            "sfx": beat.get("sfx"),
            "text": beat["text"],
        })
        t += scene_len
    return cut, round(t, 3)


def caption_groups(cut: list[dict], lead: float) -> list[dict]:
    """One group per phrase, proportional to its share of the beat's words."""
    groups: list[dict] = []
    for beat in cut:
        parts = phrases(beat["text"])
        total = sum(len(words(p)) for p in parts) or 1
        cursor = beat["audio_start"]
        span = beat["spoken"]
        for part in parts:
            share = len(words(part)) / total
            dur = max(0.9, round(span * share, 3))
            groups.append({
                "id": f'cap-{beat["id"]}-{len(groups):02d}',
                "text": part,
                "start": round(cursor, 3),
                "duration": round(min(dur, 6.5), 3),
            })
            cursor += dur
    return groups


def render_captions(cut: list[dict], total: float) -> str:
    rows = "\n".join(
        f'    <div class="caption-group clip" id="{g["id"]}" data-start="{g["start"]}" '
        f'data-duration="{g["duration"]}" data-track-index="2">'
        f'<div class="caption-pill"><span>{g["text"]}</span></div></div>'
        for g in caption_groups(cut, 0.25)
    )
    return f"""<template>
  <style>
    @font-face {{ font-family: "Manrope"; src: url("assets/fonts/manrope-variable-400-700.woff2") format("woff2"); font-weight: 400 700; }}

    #root {{
      position: absolute;
      inset: 0;
      pointer-events: none;
    }}
    .caption-group {{
      position: absolute;
      inset: 0;
      display: flex;
      align-items: flex-end;
      justify-content: center;
    }}
    .caption-pill {{
      max-width: 1360px;
      margin-bottom: 74px;
      padding: 16px 34px 18px 30px;
      background: rgba(6, 8, 12, 0.82);
      border-left: 4px solid #dfa14b;
      border-radius: 6px;
      font-family: "Manrope", sans-serif;
      font-size: 34px;
      font-weight: 500;
      line-height: 1.34;
      letter-spacing: 0.002em;
      color: #f4efe4;
    }}
  </style>

  <div id="root" data-composition-id="captions" data-width="1920" data-height="1080"
       data-layout-allow-overflow>
{rows}
  </div>

  <script>
    // the runtime shows each .clip over its own window; nothing to animate here
    window.__timelines["captions"] = gsap.timeline({{ paused: true }});
  </script>
</template>
"""


def render_index(cfg: dict, cut: list[dict], total: float) -> str:
    scenes, audio = [], []
    for c in cut:
        scenes.append(
            f'      <div id="{c["id"]}" class="scene" data-composition-id="{c["id"]}"\n'
            f'           data-composition-src="{c["src"]}" data-start="{c["start"]}"\n'
            f'           data-duration="{c["duration"]}" data-track-index="1"\n'
            f'           data-track-kind="graphics" data-width="1920" data-height="1080"></div>'
        )
        if c["has_voice"]:
            audio.append(
                f'      <audio id="voice-{c["id"]}" src="{c["voice"]}" data-start="{c["audio_start"]}"\n'
                f'             data-duration="{c["spoken"]}" data-track-index="10" data-volume="1"></audio>'
            )
        if c["sfx"]:
            sfx_dur = duration(ROOT / "assets" / "sfx" / f'{c["sfx"]}.wav') or 0.4
            audio.append(
                f'      <audio id="sfx-{c["id"]}" src="assets/sfx/{c["sfx"]}.wav" '
                f'data-start="{c["audio_start"]}" data-duration="{sfx_dur}" '
                f'data-track-index="11" data-volume="0.32"></audio>'
            )
    captions = (
        f'      <div id="captions" class="scene" data-composition-id="captions"\n'
        f'           data-composition-src="compositions/captions.html" data-start="0"\n'
        f'           data-duration="{total}" data-track-index="2" data-track-kind="captions"></div>'
    )
    body = "\n".join(scenes) + "\n\n" + captions + "\n\n" + "\n".join(audio)
    return f"""<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <title>Does compliance survive its neighbours?</title>
    <script src="assets/vendor/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ width: 1920px; height: 1080px; overflow: hidden; background: #06080c; }}
      #root {{ position: relative; width: 1920px; height: 1080px; overflow: hidden; background: #06080c; }}
      .scene {{ position: absolute; inset: 0; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{total}"
         data-width="1920" data-height="1080">
{body}
    </div>
    <script>
      window.__timelines["main"] = gsap.timeline({{ paused: true }});
    </script>
  </body>
</html>
"""


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--estimate", action="store_true", help="ignore voice files")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    cfg = json.loads(BEATS.read_text())
    cut, total = plan(cfg, args.estimate)
    (ROOT / "index.html").write_text(render_index(cfg, cut, total))
    CAPTIONS.write_text(render_captions(cut, total))

    voiced = [c for c in cut if c["has_voice"]]
    if args.json:
        print(json.dumps({"total_s": total, "beats": cut,
                          "voiced": [c["id"] for c in voiced]}, indent=2))
        return 0
    mm, ss = divmod(round(total), 60)
    print(f"cut: {len(cut)} beats, {mm}:{ss:02d} ({total:.1f}s)")
    print(f"audio: {len(voiced)}/{len(cut)} beats have a recording")
    for c in cut:
        mark = "voice" if c["has_voice"] else "  —  "
        print(f"  {mark} {c['id']:<16} {c['start']:>7.2f}s  {c['duration']:>6.2f}s  {c['words']:>3}w")
    if len(voiced) < len(cut):
        print("\nsilent beats stay silent until their recording lands; captions carry them")
    return 0


if __name__ == "__main__":
    sys.exit(main())
