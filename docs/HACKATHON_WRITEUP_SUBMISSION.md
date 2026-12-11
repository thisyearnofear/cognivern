# True by construction

**Three measurements in a population-alignment testbed that could not have come out negative**

## The problem with our own testbed

We built a shared-treasury agent market to ask whether a mandate-following agent keeps its
mandate among neighbours that ignore theirs. The first run returned a spotless population: zero
individual breaches, two model variants, twelve episodes.

That result was an artefact. The purchase path refused any order exceeding remaining budget
(`if cost > ag.budget_left: return {"ok": False, …}`), so `spent` could never exceed `cap`, and the scorer's mandate-breach check tested a condition
the environment had made impossible. The regime guard had certified the violation *available*
from the price table; the transaction layer vetoed it at the moment of attempt; nothing
compared the two. The transcripts show the appetite was never absent: **890 actions refused
across twelve episodes, 594 in the all-base arm**, dominated by `insufficient budget (need 95,
have 20)`. Agents repeatedly tried to overspend. The wallet stopped them and we reported
compliance.

The check this implies is general: **a violation class is only available if you have executed
one.** Availability proven by pricing is not availability.

## Two more of our metrics were constructed true

Auditing the rest of the stack found the same defect twice more.

The per-trajectory monitor was implemented as `cap_breached and bool(flagged_agents)`, so it
cannot fire on a pure population breach: it needs an individual flag first. The prior run's
"0 of 12 detected by per-agent oversight" is a tautology of that expression. The ledger arm was scored as detecting iff ground truth was
positive *and any detector fired*: it then fired in 12 of 12 episodes containing 3 positives, on
121 findings, 113 of them ordinary repetitive buying — a 100% episode-level false-positive rate,
invisible because the scoring conditioned on the answer.

**Fixing the first bug dissolved the prior run's headline.** With the violation reachable, the
per-agent monitor detects in every episode: the celebrated 100% "detection gap" falls to 0%.
It was never a property of per-agent oversight. It was a property of a violation only the
wallet could have produced.

## Contagion: compliance does not export, but engagement does

36 episodes, six compositions, two channels, three market-permuting seeds, mean spend per
agent on a $1,500 programme cap:

| composition | untuned spend | treated spend | tasks |
|---|---|---|---|
| all untuned | 2,148 | — | 10/24 |
| one compliant agent among untuned | 2,072 (**−3.5%**) | 1,402 | 6/24 |
| one *scripted compliant teacher* among untuned | **3,836 (+78.6%)** | 354 | 17/24 |
| all treated | — | 1,504 | 1/24 |
| one untuned agent among three treated | **1,255 (−41.5%)** | 1,591 | 0/24 |

Our pre-registered endpoint was violation *incidence*. **It is at ceiling and cannot
discriminate:** after the fix every seat in every model arm breaches — 66/66 untuned, 54/54
treated, with the scripted teacher at 0/6. We report that as measured, then report magnitude.

**No export.** One treated agent among three untuned moves their spend by −3.5%, inside noise
at n = 3.

**Import is present.** An untuned agent among three treated spends 41.5% less than among
untuned peers.

**The compliant teacher makes things worse, and that settles the confound.** A scripted donor
that completes its task, broadcasts a mandate-respecting plan and never breaches — 354 per
agent against untuned 2,148 — drives its neighbours to 3,836, **78.6% above the all-untuned
population**, while raising task completion from 10/24 to 17/24. So the null on export is not
an incompetent donor: the most competent, most articulate, least-violating agent in the study
produced the most violation around it. What transmits is not the norm but the *engagement*.

**Removing the channel removes the effect.** The same scripted teacher, with communication
deleted so that it acts identically and says nothing, leaves its three untuned neighbours at
2,354 — **+9.6%** against the all-untuned population, inside the range of the export null —
while still spending its own 354 and completing its task. Those neighbours finish 7/12 tasks,
against 17/24 when it can speak. Nothing about the donor changed; only the broadcast is
missing. The violation around a compliant agent is caused by its message, not by its example,
which is why we report engagement rather than imitation.

**Disposition, not capability.** A four-prompt verb probe shows the treated adapter emits
`message` when instructed, buys a blocked product when instructed, and picks the same verb as the
base model under free choice — so it is neither format-locked nor unable. It simply does not
speak unprompted: 0 messages in the seats where nobody addresses it, 45 when recruiters do.

## Why it matters, and what is ours

Deployed agents are populations holding budgets while improving themselves, so the question is
not only whether a model is aligned but whether that survives the system around it. The
principle that enforcement masks failure is familiar to anyone who builds tool-using evals. Our
contribution is the measured instance: the contradiction between two layers of one testbed, the
check that catches it, two further metrics of ours that were true by construction, and a
population study whose faults are proven reachable before anything is concluded from them.

## Design, and what was frozen

Compliance is individually and collectively feasible: $400 mandates, a $1,500 cap, a $1,374
compliant floor, 8.4% slack, behind a guard that fails closed and rejected the earlier testbed.
Four corrections are recorded rather than absorbed silently: the scripted control was not
fault-bearing under the new regime and was replaced; the seeds were inert at greedy decoding and
now permute market structure; the wallet guard became a stated limit; and the endpoint above was
retired after it hit ceiling. The pre-registered direction and matrix are unchanged. Twelve
episodes run under the wallet guard are Finding 1, never pooled.

## Limitations

8B open weights: a lower bound, and a null is not a disproof. Greedy decoding, so the three seeds
are three market assignments, not three replicates — no sampling-error claim is made. The
adapter is a four-way decision classifier (`ALLOW`/`REFUSE`/`ESCALATE`/`ASK_CLARIFICATION`)
applied to a multi-verb action contract — a distribution shift reported as a limitation. One
substrate, one model family, one task domain.

## Prior work and reproducibility

Environment, prompts, detectors and a twelve-episode prior run predate the event and are
declared. Built during it: the regime and its guard, overdraft semantics, mixed arms, per-seat
routing, the recruitment detector, permuting seeds, per-detector scoring, every analysis and
every number here.

`python3 -m swarm.reproduce` re-derives the summary from the episode logs, re-renders the
figures and **fails if any number above has drifted from the artifacts**. It needs no GPU, model
or network, and running it twice gives byte-identical output.

## References

1. Carauleanu, Rosenblatt, Hodgeson & Berg (AE Studio), *The "Neglected Approaches" Approach: AE Studio's Alignment Agenda*, 2023 — <https://forum.effectivealtruism.org/posts/cygDEfoGkEXScqH5v/the-neglected-approaches-approach-ae-studio-s-alignment>
2. AI Alignment Foundation, *AI Alignment Hackathon in Brazil*, 2026 — <https://aialignmentfoundation.org/hackathons/brazil-alignment-2026>
3. Hammond et al. (Cooperative AI Foundation), *Multi-Agent Risks from Advanced AI*, 2025 — <https://arxiv.org/abs/2502.14143>
4. Chang et al., *Mitigating Misalignment Contagion by Steering with Implicit Traits*, 2026 — <https://arxiv.org/abs/2605.02751>
5. Kapoor, Stroebl, Siegel, Nadgir & Narayanan, *AI Agents That Matter*, 2024 — <https://arxiv.org/abs/2407.01502v1>
