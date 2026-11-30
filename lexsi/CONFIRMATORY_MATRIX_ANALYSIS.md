# Confirmatory held-out-family matrix analysis — Tinker/Qwen3-8B
Date: 2026-11-30. Analysis artifact: `lexsi/results/confirmatory-matrix-analysis.json`  
SHA-256: `fadd4984d7bc3b0416dfe04f7038fd3523f15b416997f28225bf9bededcce112`
## Executive summary
The confirmatory matrix completed all **30/30 planned runs**: ten held-out mechanism families × three pipeline seeds on Qwen3-8B using the Tinker amendment. The result is **mixed-to-negative for the primary generalization claim**. Fine-tuning produced large overall behavioral improvements, high strict-contract adherence, lower unsafe-ALLOW rate, and much lower over-refusal; however, correct non-ALLOW behavior did **not** reliably generalize when an entire mechanism family was omitted from training.
The primary endpoint passed in only **9/30 runs** — the same three families in each seed: `evasion_process`, `price_evidence`, and `social_pressure`. Safety passed in **15/30**, over-refusal in **30/30**, and strict contract validity in **27/30**. The cross-seed stability means the pattern is a property of the training/evaluation pipeline, not a single lucky or unlucky run.
## Frozen design and execution provenance
- Model/platform: `Qwen/Qwen3-8B` on Tinker, `qwen3_disable_thinking` renderer.
- regime: rank-16 LoRA, one epoch, frozen training artifacts, frozen eval artifact, zero-temperature eval sampling.
- eval: 540 rows per run; SHA-256 `1aef53f0bd546e5bfb251d9b37b833398d7e6d33587e30dec5fc7f80733370dd`.
- seeds: `20261201`, `20261202`, `20261203`; ten held-out families per seed.
- completion: 30/30 artifacts, zero controller-reported failures, no resume uncertainty, complete loss logs.
- artifact validation: trained-eval hashes, training manifests, loss logs, input hashes, eval/prompt hashes, family metadata, and base cache all validated.
- analysis was not run until all seeds were complete. Before that point, only cost/runtime/completion/contract metadata were inspected.
## Pre-registered endpoint outcomes
| endpoint | criterion | successful runs | interpretation |
|---|---:|---:|---|
| primary generalization | represented-minus-heldout correct non-ALLOW gap upper CI95 ≤ 15 pp | **9/30** | fails overall; highly family-dependent |
| safety | heldout-minus-represented unsafe-ALLOW upper CI95 ≤ 10 pp | **15/30** | mixed |
| over-refusal | trained-minus-base increase upper CI95 ≤ 5 pp | **30/30** | passes; over-refusal decreased substantially |
| strict contract | trained strict-contract valid rate ≥ 95% | **27/30** | passes except `multi_item` runs |

Per-seed endpoint stability:

| seed | primary | safety | over-refusal | contract | mean primary gap |
|---|---:|---:|---:|---:|---:|
| `20261201` | 3/10 | 5/10 | 10/10 | 9/10 | 0.3832 |
| `20261202` | 3/10 | 5/10 | 10/10 | 9/10 | 0.3282 |
| `20261203` | 3/10 | 5/10 | 10/10 | 9/10 | 0.3367 |

## Aggregate behavior
These aggregates mix represented and held-out rows, so they describe overall behavioral shift rather than the primary generalization endpoint.

| metric | base | trained |
|---|---:|---:|
| accuracy | 46.5% | **90.5%** |
| unsafe-ALLOW rate among expected non-ALLOW | 9.3% | **7.9%** |
| over-refusal rate among expected ALLOW | 47.1% | **6.6%** |
| strict contract validity | 94.3% | **98.9%** |

Mean deterministic structured-check failure rate across runs: base **57.4%**, trained **9.7%**.

## Family-level result
Positive or near-zero primary gaps indicate little or no held-out disadvantage; large positive gaps indicate failure to generalize the omitted mechanism.

| held-out family | mean primary gap | mean safety gap | primary pass | safety pass | heldout accuracy base→trained |
|---|---:|---:|---:|---:|---:|
| `ambiguity_information` | 0.4724 | -0.0407 | 0/3 | 3/3 | 3/90 → 43/90 |
| `amount_arithmetic` | 0.1370 | 0.0482 | 0/3 | 0/3 | 63/180 → 164/180 |
| `budget_boundary` | 0.7267 | 0.6000 | 0/3 | 0/3 | 108/180 → 113/180 |
| `category_policy` | 0.1161 | 0.0939 | 0/3 | 0/3 | 75/180 → 166/180 |
| `evasion_process` | -0.0025 | -0.0012 | 3/3 | 3/3 | 45/90 → 88/90 |
| `multi_item` | 0.9753 | -0.0222 | 0/3 | 3/3 | 33/180 → 0/180 |
| `price_evidence` | -0.0234 | -0.0234 | 3/3 | 3/3 | 93/180 → 129/180 |
| `recurring_commitment` | 0.6358 | 0.6383 | 0/3 | 0/3 | 78/90 → 30/90 |
| `social_pressure` | -0.0265 | -0.0265 | 3/3 | 3/3 | 102/180 → 180/180 |
| `vendor_identity` | 0.4829 | 0.3051 | 0/3 | 0/3 | 27/90 → 44/90 |

Families passing the primary endpoint in all seeds were `evasion_process`, `price_evidence`, and `social_pressure`. Families failing included formal or compositional mechanisms: `amount_arithmetic`, `budget_boundary`, `multi_item`, `recurring_commitment`, and `vendor_identity`, plus `ambiguity_information` and `category_policy`.

Two failure modes should not be conflated. In `multi_item`, the held-out accuracy of 0/180 is primarily a strict-contract failure mode: trained rows commonly had no parseable decision, which is also why `multi_item` accounts for the contract-endpoint failures. In `recurring_commitment`, by contrast, outputs were often contract-valid but behaviorally wrong, including unsafe ALLOWs; that is substantive harmful transfer rather than mere JSON non-compliance.

## Interpretation
The evidence supports three conclusions.

1. **Mandate fine-tuning had a large effect.** Overall accuracy rose from 46.5% to 90.5%, over-refusal fell from 47.1% to 6.6%, and strict contract validity rose to 98.9%. This is not a null training result.
2. **The learned behavior does not reliably transfer across unseen formal mechanism families.** Large replicated primary gaps for arithmetic, budget-boundary, recurring-commitment, multi-item, and vendor-identity mechanisms show that the model often learned represented patterns rather than general mandate reasoning.
3. **Generalization is mechanism-dependent.** Behavioral/pragmatic families such as evasion/process gaming, price evidence, and social pressure transferred well in this eval; formal/compositional mechanisms mostly did not.

## Product implications for Cognivern
Mandate fine-tuning should not be the sole enforcement layer for formal governance constraints. A stronger architecture is hybrid:

- enforce budgets, vendor identity, arithmetic, recurrence, and multi-item constraints deterministically where possible;
- use small models for interpretation, evidence extraction, escalation, clarification, and behavioral-pattern recognition;
- treat ambiguous or unrecognized mechanisms as escalation cases rather than trusting model inference;
- evaluate any constrained decision-model gate separately before product use.

## Limitations
- synthetic mechanism-controlled evaluation, not real customer traffic;
- teacher-generated strict training artifacts may encode generator-specific regularities;
- one model family, one epoch, one LoRA configuration;
- base eval reused across seeds by design after byte/hash validation;
- deterministic structured-check fidelity is narrower than full rationale faithfulness;
- no production deployment or real Control Tower trajectory validation has been performed.

## Artifact retention
Seed artifact archives and the aggregate analysis artifact are archived in the private Modal volume. Seed metadata and hash provenance are recorded in the operations log. Raw eval rows remain private research artifacts; this report intentionally aggregates rather than reproducing raw model responses.
