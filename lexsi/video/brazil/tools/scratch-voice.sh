#!/usr/bin/env bash
# Scratch timing track: macOS `say` renders each beat so the cut can be
# previewed and its pacing judged before any recording exists.
#
# This is NOT the shipped audio. The rules say the video is narrated by the
# entrant, so the real narration is recorded by hand into the same filenames
# and this script's output is overwritten. Keep it only for timing previews.
set -euo pipefail
cd "$(dirname "$0")/.."

VOICE="${VOICE:-Daniel}"
RATE="${RATE:-159}"
mkdir -p assets/voice-scratch /tmp/hf-scratch

python3 - "$VOICE" "$RATE" <<'PY'
import json, subprocess, sys, pathlib
voice, rate = sys.argv[1], sys.argv[2]
cfg = json.loads(pathlib.Path("beats.json").read_text())
for i, beat in enumerate(cfg["beats"], start=1):
    out = pathlib.Path("assets/voice-scratch") / (pathlib.Path(beat["voice"]).stem + ".wav")
    aiff = pathlib.Path("/tmp/hf-scratch") / f"{out.stem}.aiff"
    subprocess.run(["say", "-v", voice, "-r", rate, "-o", str(aiff), beat["text"]], check=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(aiff),
                    "-ar", "48000", "-ac", "1", str(out)], check=True)
    print(f"scratch {out}")
PY

python3 tools/retime.py
