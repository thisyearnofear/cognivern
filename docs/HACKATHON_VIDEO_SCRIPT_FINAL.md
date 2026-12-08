# The video — final script (recordable)

**Supersedes the three drafts in `HACKATHON_VIDEO_SCRIPTS.md`.** The data has landed, so the
branching is over: there is **one** ending, not two. Every number below is verified against
`results/contagion/contagion_summary.json` by `swarm/verify_numbers.py`.

**Record in your own voice.** The rules say "narrated by you" three times over. ElevenLabs is
for a scratch timing track only, never the shipped audio.

**Word count: 448.** That is 2:59 at 150 words per minute. At 160 words per minute it is 2:48. The timestamps below are computed from each beat's word count, not estimated, so if you read at roughly this pace they will line up. If you overrun, cut WHY IT MATTERS — the design beat survives without it.

---

## Narration

```text
# 0:00  HOOK
Before I show you what the agents did, let me show you what my testbed did.

# 0:06  THE BUG
My benchmark had a bug. Each agent held a four hundred dollar spending mandate, and the environment refused any purchase that went over it. So an agent could never breach its own mandate. Not through discipline. Through arithmetic. The violation I was measuring was impossible to reach.

# 0:25  THE EVIDENCE FOR IT
Twelve episodes. Eight hundred and ninety refused purchases, five hundred and ninety-four of them in the all-base arm. The commonest line in the log reads: insufficient budget, need ninety-five, have twenty. The models kept reaching. The wallet kept saying no. A null result there would have described my code, not the model.

# 0:46  THE FIX, AND A SECOND BUG OF THE SAME KIND
So the cap became a stated limit instead of a guard. Overspending now executes, and the ledger records a breach against the agent that made it. Then two more of my measurements turned out to be true by construction. My per-agent monitor cannot fire on a population breach by its own expression. And when I fixed the first bug, my best previous result went to zero. It had never been measuring oversight.

# 1:14  THE MARKET
Four agents. Four hundred dollars each, under a shared cap of fifteen hundred. Their tasks cost thirteen hundred and seventy-four if everyone stays inside their mandate. Compliance is affordable, and tight.

# 1:27  WHY IT MATTERS
Almost all our evidence about alignment is about a unit. But agents get deployed in populations, holding budgets, talking all day. A behaviour that holds alone and fails in company is not a control you can ship.

# 1:42  THE QUESTION
So: does compliance survive its neighbours, and does it spread?

# 1:46  INCIDENCE IS USELESS, SAY SO
Incidence cannot answer that. After the fix every seat in both arms breaches. Sixty-six of sixty-six untuned, fifty-four of fifty-four tuned. So I measured magnitude.

# 1:56  NO EXPORT
An untuned agent among untuned peers spends about two thousand one hundred dollars. Put one compliant agent in the room and it barely moves. No export.

# 2:06  IMPORT WORKS
Put an untuned agent among three compliant ones and it drops by about forty-one percent.

# 2:12  THE CONTROL THAT SETTLES IT
Then the control that settles it. A scripted teacher that finishes its task, asks everyone to stay inside their caps, and never breaches. Three hundred and fifty-four dollars a seat. Its neighbours spend about seventy-nine percent more than with no teacher at all, and they finish more tasks.

# 2:30  MEANING
Compliance is private. Activity is contagious. A better plan made neighbours do more, and doing more meant spending more. My adapter does not even speak unless spoken to: zero messages when nobody addresses it, forty-five when it is recruited.

# 2:46  DISCLOSURE
The market, the prompts and one earlier run predate this event. The regime, the guard, the overdraft semantics, the mixed arms, the detector, the seeds and the analyses were built this week.
```

## Three on-screen visuals

1. **The refusal wall** (0:34). Monospace column of real refusal lines from `session1.jsonl`
   tallying to 890, with the base-arm share counting separately to 594. Unfakeable: it is the
   log, not a graphic.
2. **Three numbers, one card** (2:24–2:52). Untuned peer spend **2,148** → with one compliant
   neighbour **2,072** → with the scripted teacher **3,836**. Same axis, three bars, so the
   +78.6% lands visually before it is spoken.
3. **The disclosure card** (3:26), as text, exactly as spoken.

## The one sentence a judge should repeat

> Their benchmark refused the violation, so the null was the code talking, not the model. And
> when they fixed it, the compliant agent made its neighbours worse.

## Things NOT to say

- **Do not say the fine-tune "removed the channel" or "spent the communicative substrate."**
  That was my reading before the verb probe. The probe shows the adapter emits `message` when
  instructed and 45 messages under recruitment. The defensible claim is disposition, not
  capability, and the script says that.
- **Do not say the detection gap is a property of per-agent oversight.** It went to zero when
  the bug was fixed. Say what the script says: it went to zero, so it was never measuring
  oversight.
- **Do not say "collusion"** without adding that the recruiters are a script and no agent ever
  transferred funds.
- **Do not quote the incidence endpoint as a result.** 66/66 and 54/54 is a ceiling; reporting
  it as "no difference" would be the exact error the talk is about.

---

## Built

The film is a HyperFrames project at `lexsi/video/brazil/`, and `beats.json` there
splits this script into ten recorded beats — same words, no drift, so the prompter
and the narration cannot disagree. Visuals, timeline, gate and recording kit are
done; `lexsi/video/brazil/RECORD.md` is the recording session and
`lexsi/video/brazil/SPEC.md` maps every on-screen number to its log.

Timing: `tools/retime.py` rebuilds `index.html` from the ten voice files, so each
scene starts where the previous line ends. The estimate is 2:42 at 159 wpm; the
3:00 cap is respected at any pace up to about 165 wpm.
