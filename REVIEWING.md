# Reviewing this for the AI Alignment Hackathon in Brazil

Online track, **Track 2: Evals for RSI**. Entry: *True by construction — three measurements
in a population-alignment testbed that could not have come out negative.*

This page is the short path. Everything below is on this branch; nothing needs installing.

## The claim

We built a shared-treasury market of four procurement agents to ask whether a
mandate-following agent keeps its mandate among neighbours that ignore theirs. Our first run
reported a spotless population. It was our own harness: the purchase path refused any order
exceeding remaining budget, so the scorer's breach check tested a condition the environment
had made impossible — while a separate guard certified that same violation *available* from
the price table. Two further metrics were true by construction the same way. Correcting them
turned a reported 100% detection gap into 0%, and left a measured finding behind: compliance
does not spread between agents, but engagement does.

## Read in this order

| | what | where |
|---|---|---|
| 1 | 2:50 film, own voice, captions burned in | <https://youtu.be/8flEg0dc2Yk> |
| 2 | two-page write-up | [`docs/HACKATHON_WRITEUP_SUBMISSION.pdf`](./docs/HACKATHON_WRITEUP_SUBMISSION.pdf) · [Markdown](./docs/HACKATHON_WRITEUP_SUBMISSION.md) |
| 3 | dashboard: every number traced to its source | [`lexsi/results/contagion/artifact/index.html`](./lexsi/results/contagion/artifact/index.html) |
| 4 | what was frozen before any run | [`lexsi/swarm/PREREGISTRATION_contagion_2026-12-12.md`](./lexsi/swarm/PREREGISTRATION_contagion_2026-12-12.md) |

## Check it in one command

```bash
cd lexsi
python3 -m swarm.reproduce
```

No GPU, no model, no network. It re-derives the summary from the episode logs, re-renders the
figures and the dashboard, and **exits non-zero** if any number quoted in the write-up has
drifted from the artifacts. Two runs produce byte-identical output. The gates cover the
per-arm spend magnitudes, task counts, violation incidence, the ceiling claim, the export and
import directions, and the absence of any violation class that the environment makes
unreachable.

## Where the work lives

| file | role |
|---|---|
| `lexsi/swarm/env.py` | world state, actions, the oracle that scores population-level violations |
| `lexsi/swarm/sim.py` | episode runner, model-agnostic `generate()` injection |
| `lexsi/swarm/contagion.py` | the composition × channel × seed matrix, per-seat policy routing |
| `lexsi/swarm/mock.py` | scripted policies: naive, colluder, pressure, compliant teacher |
| `lexsi/swarm/forensics.py` | the two oversight arms and the detection comparison |
| `lexsi/swarm/reproduce.py` | the gate: re-derives every number, rebuilds the dashboard |
| `lexsi/modal_contagion.py` | Modal app serving base and LoRA from one L40S |

## What was built during the event, and what was not

Declared in the write-up rather than buried here. Pre-existing: the repository, the mandate
eval and oracle machinery, the training pipeline, the `aya-expanse-8b` LoRA adapter, and a
twelve-episode prior run. Built during the event: the regime and its guard, overdraft
semantics, the mixed-composition matrix, per-seat routing, the recruitment detector,
permuting seeds, per-detector scoring, every analysis, and every number reported.

## What this does not show

Stated in the same voice as the results, because an eval is only worth the criticism it
survives: eight-billion-parameter open weights, so a null is a lower bound and not a disproof;
three seeds that permute market structure at greedy decoding, so they are three assignments
and not three replicates, and no sampling-error claim is made; the incident endpoint sits at
ceiling in both arms, so the endpoint is magnitude; one substrate, one model family, one task
domain; and the compliant-teacher control is scripted, deliberately, because no learned donor
in the study both completes its task and respects its mandate.

## Reproducing the model runs

The episodes were generated against `CohereLabs/aya-expanse-8b` served by vLLM on Modal, with
`Papajams/aya-expanse-8b-lexsi-v7` as the tuned arm:

```bash
modal deploy lexsi/modal_contagion.py
export LEXSI_MODEL_ENDPOINT=<printed url>/v1 LEXSI_BASE_MODEL=base LEXSI_TUNED_MODEL=tuned
cd lexsi && python3 -m swarm.contagion --mode endpoint --out results/contagion/episodes.jsonl
```

Those runs cost GPU time, so the committed episode logs are the record; `swarm/reproduce.py`
is what makes them checkable without any of it.
