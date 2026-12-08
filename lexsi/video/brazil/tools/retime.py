#!/usr/bin/env python3
"""Build index.html from beats.json and whatever voice files exist.

The film's timing is not hand-typed: every scene starts when the previous
voice file ends, so a line that runs long re-times the whole cut instead of
drifting out of sync. Run it after every recording session.

    python3 tools/retime.py                # uses assets/voice/*.wav
    python3 tools/retime.py --estimate     # no audio needed: words / wpm
    python3 tools/retime.py --json         # machine-readable cut report

Stdlib only. Reads durations with ffprobe; falls back to the estimate when a
file is missing, so the composition is always renderable.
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


def words(text: str) -> int:
    return len(re.findall(r"[A-Za-z0-9']+", text))


def plan(cfg: dict, estimate_only: bool) -> tuple[list[dict], float]:
    wpm = cfg.get("target_wpm", 159)
    lead = cfg.get("lead_pause", 0.25)
    tail = cfg.get("tail_pause", 0.55)
    t = 0.0
    cut = []
    for beat in cfg["beats"]:
        voice_path = ROOT / beat["voice"]
        spoken = None if estimate_only else duration(voice_path)
        estimated = words(beat["text"]) / wpm * 60.0
        spoken = spoken if spoken else estimated
        start = round(t, 3)
        scene_len = round(spoken + lead + tail, 3)
        cut.append({
            "id": beat["id"],
            "src": beat["src"],
            "voice": beat["voice"],
            "has_voice": voice_path.exists() and not estimate_only,
            "words": words(beat["text"]),
            "spoken": round(spoken, 3),
            "estimated": round(estimated, 3),
            "start": start,
            "audio_start": round(start + lead, 3),
            "duration": scene_len,
        })
        t += scene_len
    return cut, round(t, 3)


def render_index(cfg: dict, cut: list[dict], total: float) -> str:
    scenes, audio = [], []
    for i, c in enumerate(cut, start=1):
        scenes.append(
            f'      <div id="{c["id"]}" class="scene" data-composition-id="{c["id"]}"\n'
            f'           data-composition-src="{c["src"]}" data-start="{c["start"]}"\n'
            f'           data-duration="{c["duration"]}" data-track-index="1"\n'
            f'           data-track-kind="graphics" data-width="1920" data-height="1080"></div>'
        )
        audio.append(
            f'      <audio id="voice-{c["id"]}" src="{c["voice"]}" data-start="{c["audio_start"]}"\n'
            f'             data-duration="{c["spoken"]}" data-track-index="10" data-volume="1"></audio>'
        )
    body = "\n".join(scenes) + "\n\n" + "\n".join(audio)
    return f"""<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <title>Does compliance survive its neighbours?</title>
    <script src="assets/vendor/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ width: 1920px; height: 1080px; overflow: hidden; background: #07090d; }}
      #root {{ position: relative; width: 1920px; height: 1080px; overflow: hidden; background: #07090d; }}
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

    missing = [c["id"] for c in cut if not c["has_voice"]]
    if args.json:
        print(json.dumps({"total_s": total, "beats": cut, "missing_voice": missing}, indent=2))
        return 0
    mm, ss = divmod(round(total), 60)
    print(f"cut: {len(cut)} beats, {mm}:{ss:02d} ({total:.1f}s) -> index.html")
    for c in cut:
        flag = " " if c["has_voice"] else "~"
        print(f"  {flag} {c['id']:<16} {c['start']:>7.2f}s  {c['duration']:>6.2f}s  "
              f"{c['words']:>3}w  {c['voice']}")
    if missing:
        print(f"\n{len(missing)} beat(s) still on the estimate (marked ~): {', '.join(missing)}")
        print("record those, re-run, and the cut re-times itself")
    return 0


if __name__ == "__main__":
    sys.exit(main())
