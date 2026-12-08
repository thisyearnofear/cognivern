# Recording the narration — 10 files, one sitting

The video is judged as narrated by *you*. So this is the one part I cannot do:
no text-to-speech, no voice cloning, not even for a line. (A scratch robot voice
already exists in `assets/voice/` from `tools/scratch-voice.sh` purely to time
the cut; it gets overwritten by your files and never ships.)

## What to do

1. Open `beats.json` — every beat's `text` is the exact line to read, and the
   same lines are printed in `recordings/` as one file per beat.
2. Record each beat as a **separate file**, in order:
   `01.wav`, `02.wav`, … `10.wav`, saved into `assets/voice/`.
3. Any recording app is fine (Voice Memos → export, Audacity, QuickTime).
   Mono, 48 kHz, WAV. Quiet room, phone on airplane mode, no music.
4. Read at a natural pace. Do **not** stretch or rush to hit a timestamp —
   the timeline re-times itself around your actual durations.
5. Fluff a sentence? Stop, breathe, read that sentence again in the same take.
   I trim the bad attempt. Don't re-record whole beats for one word.
6. Then: `python3 tools/retime.py` and the cut rebuilds itself. I re-check and
   render.

## How long it should take

About two and a half minutes of speech. Budget 20 minutes including pickups.
Read the beat aloud once before hitting record — the sentences are built to be
read, with the numbers spelled out (`two thousand one hundred`, not `2,148`).

## The three lines that carry the submission

If a line comes out flat, redo these first — a judge will quote one of them:

- `01`: "Before I show you what the agents did, let me show you what my testbed did."
- `03`: "The models kept reaching. The wallet kept saying no."
- `08`: "Its neighbours spend about seventy-nine percent more than with no teacher at all."

## Delivery

Do not perform it. This is a lab notebook read aloud: unhurried, plainly
interested, slightly dry. The numbers are the drama — anything theatrical in the
voice fights them. Pause is fine; fillers (`so`, `um`) are not, so start again
when one lands.
