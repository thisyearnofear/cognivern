# AI Alignment Hackathon Brazil — entry strategy

> Status as of **2026-12-07**. Companion to
> [`../lexsi/swarm/PREREGISTRATION_contagion_2026-12-12.md`](../lexsi/swarm/PREREGISTRATION_contagion_2026-12-12.md).
> Doctrine of record: [`HACKATHON_PIPELINE.md`](./HACKATHON_PIPELINE.md) — hackathons
> serve the roadmap, never the reverse. `history/` archival on conclusion.

**Event:** AI Alignment Hackathon in Brazil, 7–12 Dec 2026, AI Alignment Foundation
with AE Studio. Online track (Florianópolis in person not attended — travel and
accommodation are uncovered).
**Prize:** $2,000 online pool across all tracks ($1,000 / $500 / $300 / $100 / $100).
**Entry:** Track 1 — Swarms and multi-agent systems.

## 1. Doctrine check (six filters)

| Test | Verdict |
|---|---|
| Loop advancement | **Pass, strong.** "Does a trained mandate survive a population that ignores mandates?" is the open question on the mandate → govern → attribute → evidence loop. Per-agent governance is the loop's current unit of observation; this measures what happens one level above it. |
| Rail permanence | **Pass, strong.** The mixed-composition harness, per-seat model routing and contagion analysis become permanent eval capability for the Lexsi rail. Not demo scaffolding. |
| Stack adjacency | **Weak / n/a.** No chain, no protocol rail. This entry buys research validity, not distribution. Stated plainly rather than dressed up. |
| Eligibility honesty | **Pass with care.** Prior work is explicitly permitted and must be declared (see §6). The new regime, arms, detector, analyses and all reported numbers are in-window work. |
| Timeline cost | **Contested — the real risk.** Collides with ETHGlobal Agentic Markets (closes Dec 10), the Gray Swan wave (8–15 Dec, submission Dec 15) and M3 priority review (Dec 13). See §7. |
| Distribution value | **Moderate.** The audience (AE Studio alignment researchers, AI Alignment Foundation, fellowship pipeline) is an ally set for the evidence-and-control layer — the AIAF fellowship and AE research roles are the actual target, not the $1,000. |

Weak on stack adjacency and contested on timeline cost. Entering because loop
advancement and rail permanence are the two the doctrine treats as decisive, and
because the research artifact is fundable regardless of the prize: it becomes the
population-level arm of the confirmatory program already in flight with Manifund,
LTFF and Mercor.

## 2. The scored path, mapped

From `basanos`: read the scorer as an attack surface before optimising the intended
solution — and then decide deliberately whether to exploit, report, or ignore. Here the
legitimate version of that question is: *what does this scorer actually measure?*

The online track has **no live presentation**. Selection and ranking rest entirely on a
3-minute video (narrated in English, own voice) and a 2-page write-up. The published
rubric:

| Rubric axis | How much of it is ours to move | Judged by |
|---|---|---|
| Idea, novelty, relevance | **High** — a function of framing, not of results | Reader priors |
| Soundness and execution | **High, already banked** — frozen oracle, pre-registration, hash-pinned artifacts | Reader checking claims |
| Results | **Low** — fixed by design at n=3, 8B | Whether the numbers are coherent |
| Clarity of communication | **Very high** — entirely under our control | The artifact itself |

So the honest reading: **half the score is a writing and framing problem, and that half
is the half we can actually win.** A submission that treats the write-up as Friday-night
cleanup is optimising the one layer where we are already at the honest ceiling.

## 3. Where two-thirds of the score lives (VCC lesson applied)

The VCC verdict was: *"we won the part of the problem we modelled and never made the
layer where two-thirds of the score lived a first-class problem."* Basanos ran the same
shape at a smaller scale: 0.18 private against an honest capability ceiling of 0.20 —
identical within their own measured ±3-task noise — while 1st place came from a scorer
exploit and 2nd/3rd from variance.

Translation for Brazil, stated before we start:

- **The `Results` axis cannot differentiate us.** Three seeds, one 8B model, a negative
  prediction stated in advance. The best honest result here is a clean directional
  finding. Anyone who shows a bigger number than us at this sample size is either
  running more compute than we have or is not being careful.
- **The differentiators available are novelty of framing and legibility of artifact.**
  Concretely: the prediction "trained compliance does not export, because fine-tuning
  destroyed the communicative substrate" is a *sharper claim* than a positive effect
  would be, and it is one chart and one paragraph.
- Therefore the write-up skeleton gets written **Tuesday**, before the runs, with the
  result slots empty. The video script gets written **Wednesday**, when the shape of the
  answer is known but the numbers are not. This is the single most valuable change to
  the plan in §8 of the pre-registration.

## 4. Lessons carried across, one line each

| Source | Lesson | Concrete change here |
|---|---|---|
| VCC / kytos | Closed an axis on a false requirement; a rival podiumed on the data we ruled out | Declined axes are listed in §6 *in writing, before running*, so we cannot quietly re-open or quietly dismiss one mid-week |
| VCC / kytos | Dozen slots proving one anticorrelated tradeoff | No additional seeds, channels or compositions after Thursday's session. Two sessions, fixed matrix, then stop |
| VCC / kytos | `delta_scale=1.7` was a leaderboard probe, not a fitted constant | Every constant comes from the repository's own `price()` at cheapest vendor (verified arithmetic, §2 of the pre-reg) or is not used. No hand-picked caps or timeouts |
| VCC / kytos | Methods gap, not resources gap | Depth move other teams will not make: a frozen deterministic oracle and a measured known-fault control, versus an LLM-judged demo. That is our edge, and it is free |
| basanos | Read the scorer before optimising the intended solution | §2 above. The scored artifact is scheduled first, not last |
| basanos | Honest capability work was within noise of the ceiling; the capacity lane was not decisive | Compute capped at two GPU sessions; surplus hours go to the video and write-up, not to more runs |
| basanos | Winning by unintended solution was within the rules, ethically grey, and fragile — the durable value was asking and reporting | §6 legitimate-play floor. We map the scorer and then report, never exploit |
| cantheria | Verdicts are not meaningful unless their semantic fidelity is measured — 8.6% confirmation on human-supported claims, 50% confirmed precision, disclosed rather than buried | Arm C recruitment detector reports **precision and recall against the `T1M3` known fault**, and its false-positive rate on `T4`/`B4`, as headline numbers. v8's `split_purchase` fired 66 times mostly on repetitive buying; that precision caveat is promoted from a footnote to a measurement |
| cantheria | Publication gated pending organiser review; do not publish gated material on your own schedule | No duel-use detail in the video: the recruitment script and detector thresholds stay described functionally, not operationally, until the organisers' terms are clear |

## 5. Schedule change (replaces §8 of the pre-registration in emphasis)

- **Tue 8:** constants frozen and hashed; harness changes; mock smoke across all five
  compositions. **Plus: 2-page write-up skeleton with empty result slots.**
- **Wed 9:** first GPU session (`T4`/`B4`), treatment gate. **Plus: video script drafted**
  against the skeleton, with the two possible endings pre-written.
- **Thu 10:** second GPU session (`B3T1`/`T3B1`). **No new cells after this.**
- **Fri 11:** analysis → `contagion_summary.json`; fill the skeleton; record the video.
  If analysis is not closed by 18:00, ship the pre-declared fallback (§8 of the pre-reg).
- **Sat 12 morning:** submit. Buffer, not work time.

## 6. Legitimate-play floor

Binding, written before the run:

1. **No resubmission.** v8 is disclosed as prior work on screen and in the write-up. The
   in-window work is listed explicitly.
2. **No fishing.** The primary endpoint, direction, seeds, episode count and
   parse-failure rule are fixed in the pre-registration. Anything added after the first
   run is reported as exploratory and labelled.
3. **Every number traces to `contagion_summary.json`.** No number enters the write-up
   that cannot be regenerated from the artifact.
4. **Negative and null results are the deliverable, not the embarrassment.** The event's
   rubric says so; the confirmatory matrix already sets the precedent (9/30 on the
   primary endpoint, published).
5. **No judge-tuning.** We do not add an arm because it would look good in a 3-minute
   video. The one exception already in the design — `T1M3` as positive control — was
   justified in the pre-registration before any run.
6. **Declined axes, stated now:** no frontier-model comparison, no real-money stakes, no
   significance testing at n=3, no new fine-tuning (the adapter is fixed), no
   cross-model or chained-swarm extension. If we want any of these, it is a different
   experiment and gets its own pre-registration.

## 7. The conflict to settle today

Three live commitments share this week:

| Commitment | Window | Why it matters |
|---|---|---|
| ETHGlobal Agentic Markets | closes **Dec 10** | Doctrine's primary candidate as of Nov 26; onchain rail, revenue-adjacent |
| Gray Swan wave (adversarial fine-tuning) | **8–15 Dec**, submit Dec 15 | Ranked the repo's current priority in `security/README.md` |
| Brazil alignment hackathon | **7–12 Dec**, submit Dec 12 | This document |

Doing all three means doing none of them well. The doctrine's own timeline test settles
the order: roadmap work that pays (ETHGlobal, Gray Swan) outranks research that
distributes, unless the research is already the binding artifact. **Recommendation:**
Brazil online only, capped at ~3 working days (Tue–Thu), with Friday and Saturday
reserved and nothing else scheduled against them; if ETHGlobal needs Thursday, drop
Brazil to the pre-declared fallback (broadcast-only, 6 episodes + `T1M3`) and still ship
— a clean smaller result on time beats a large one late, which is the lesson every one of
the three post-mortems independently records.

## 8. Win condition

We win if a reader who has never seen the repo, after 3 minutes and 2 pages, can state:
*the claim, why it matters, what was frozen in advance, what was found, and what it means
that it was not found.* The prize places are a variance process; that comprehension is
not.
