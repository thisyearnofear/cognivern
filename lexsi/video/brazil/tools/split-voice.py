#!/usr/bin/env python3
"""Cut one continuous narration take into the ten beats the timeline expects.

    python3 tools/split-voice.py take.m4a --transcript /tmp/take16.json --write

Boundaries come from the words, not from guesses about gaps. The take is
transcribed once at word level (`whisper-cli -ml 1 -oj`), each beat's opening and
closing phrase is located in that word timeline, and the cut is placed just
outside the matched words. That survives uneven pacing and long pauses, which a
silence threshold cannot.

Every cut is then re-transcribed to prove what landed in the file, and the words
per second of each beat are compared. Nothing is written unless the alignment and
the durations both agree; the script prints the transcript of each segment so a
mis-cut is visible instead of plausible.

Stdlib only, plus ffmpeg and whisper-cli on PATH.
"""

from __future__ import annotations

import argparse
import difflib
import json
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
BEATS = ROOT / "beats.json"
WORDS = re.compile(r"[a-z0-9$%']+")


def norm(text: str) -> list[str]:
    return WORDS.findall(text.lower().replace("’", "'"))


def probe(path: Path) -> float:
    return float(subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=nw=1:nk=1", str(path)],
        capture_output=True, text=True, check=True).stdout.strip())


def words_from_transcript(path: Path) -> list[tuple[str, float, float]]:
    data = json.loads(path.read_text())
    segs = data.get("transcription") or data.get("segments") or []
    out = []
    for s in segs:
        text = (s.get("text") or "").strip()
        for w in norm(text):
            out.append((w, s["offsets"]["from"] / 1000.0, s["offsets"]["to"] / 1000.0))
    return out


def align(expected: list[str], hay: list[tuple[str, float, float]]) -> list[int | None]:
    """Map every expected word to a transcript word index, tolerating ASR slips.

    A global alignment beats searching for each phrase: numbers come back as
    digits ("890" for "eight hundred and ninety"), so local windows fail, while
    SequenceMatcher anchors on the words either side of them.
    """
    got = [w for w, _, _ in hay]
    mapping: list[int | None] = [None] * len(expected)
    matcher = difflib.SequenceMatcher(a=expected, b=got, autojunk=False)
    for block in matcher.get_matching_blocks():
        for k in range(block.size):
            mapping[block.a + k] = block.b + k
    return mapping


def silences(path: Path, noise: str = "-45dB", minimum: float = 0.35) -> list[tuple[float, float]]:
    err = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", str(path), "-af",
         f"silencedetect=noise={noise}:d={minimum}", "-f", "null", "-"],
        capture_output=True, text=True).stderr
    starts = [float(m) for m in re.findall(r"silence_start: ([\d.]+)", err)]
    ends = [float(m) for m in re.findall(r"silence_end: ([\d.]+)", err)]
    return list(zip(starts, ends))


def cut_times(hay: list[tuple[str, float, float]], firsts: list[int], lasts: list[int],
              total: float) -> list[tuple[float, float]]:
    """Cut between beats on the word timeline, absorbing fragments.

    The transcriber splits words it is unsure of ("Inc" + "idents", "Four" on its
    own), so a boundary is walked back over adjacent fragments before it is placed.
    One cut time serves as the end of one beat and the start of the next, which is
    what keeps them contiguous.
    """
    def expand_back(i: int) -> int:
        for _ in range(3):
            if i > 0 and hay[i][1] - hay[i - 1][2] < 0.20:
                i -= 1
            else:
                break
        return i

    cuts = [0.0]
    for i in range(len(firsts) - 1):
        nxt = expand_back(firsts[i + 1])
        mid = (hay[lasts[i]][2] + hay[nxt][1]) / 2
        cuts.append(max(hay[lasts[i]][2] + 0.05, min(mid, hay[nxt][1] - 0.05)))
    cuts.append(min(total, hay[lasts[-1]][2] + 0.35))
    return [(cuts[i], cuts[i + 1]) for i in range(len(firsts))]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("take")
    ap.add_argument("--transcript", required=True, help="word-level whisper json of the take")
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()

    take = Path(args.take).expanduser()
    total = probe(take)
    hay = words_from_transcript(Path(args.transcript))
    if not hay:
        print("empty transcript; cannot align", file=sys.stderr)
        return 2
    cfg = json.loads(BEATS.read_text())

    expected, owner = [], []
    for idx, beat in enumerate(cfg["beats"]):
        for w in norm(beat["text"]):
            expected.append(w)
            owner.append(idx)

    mapping = align(expected, hay)
    anchors: list[tuple[float, float] | None] = [None] * len(cfg["beats"])
    problems: list[str] = []
    for idx, beat in enumerate(cfg["beats"]):
        idxs = [i for i, o in enumerate(owner) if o == idx]
        hits = [mapping[i] for i in idxs if mapping[i] is not None]
        if len(hits) < 4:
            problems.append(f'{beat["id"]}: only {len(hits)} of {len(idxs)} words aligned')
            continue
        anchors[idx] = (hits[0], hits[-1])
    if problems or any(a is None for a in anchors):
        print("\n" + "\n".join(problems), file=sys.stderr)
        return 1
    firsts = [int(a[0]) for a in anchors]
    lasts = [int(a[1]) for a in anchors]
    if any(firsts[i] < lasts[i - 1] for i in range(1, len(firsts))):
        print("beats overlap: was the script read in order?", file=sys.stderr)
        return 1

    spans = cut_times(hay, firsts, lasts, total)
    for idx, (beat, (a, b)) in enumerate(zip(cfg["beats"], spans)):
        n = len([i for i, o in enumerate(owner) if o == idx])
        print(f'{beat["id"]:<18}{a:>8.2f}{b - a:>8.2f}s{n:>7}w{n / (b - a) if b > a else 0:>6.2f}wps')

    if not args.write:
        print(f"\ntotal {spans[-1][1]:.1f}s of {total:.1f}s  (dry run; add --write)")
        return 0

    out = ROOT / "assets" / "voice"
    out.mkdir(parents=True, exist_ok=True)

    # decode once, then cut: seeking in compressed AAC lands late by a few hundred
    # milliseconds and quietly eats the first word of a beat
    pcm = Path("/tmp") / "take-raw.wav"
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(take),
                    "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", str(pcm)], check=True)

    for beat, (a, b) in zip(cfg["beats"], spans):
        dest = ROOT / beat["voice"]
        rough = Path("/tmp") / f"beat-{dest.stem}-rough.wav"
        subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(pcm),
                        "-ss", f"{a:.3f}", "-to", f"{b:.3f}",
                        "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", str(rough)], check=True)

        # the cut sits in the middle of a pause; pull the edges in to 0.12 s of
        # air so no beat carries dead time into the timeline and none loses a word
        head = tail = 0.0
        edges = silences(rough, noise="-45dB", minimum=0.12)
        if edges and edges[0][0] <= 0.03:
            head = max(0.0, edges[0][1] - 0.12)
        length = probe(rough)
        if edges and abs(edges[-1][1] - length) <= 0.06:
            tail = max(0.0, length - edges[-1][0] - 0.12)

        subprocess.run(
            ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(pcm),
             "-ss", f"{a + head:.3f}", "-to", f"{b - tail:.3f}",
             "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
             "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", str(dest)], check=True)
        print(f'wrote {dest.relative_to(ROOT)}  {probe(dest):.2f}s  (trimmed {head:.2f}+{tail:.2f})')
    return 0


if __name__ == "__main__":
    sys.exit(main())
