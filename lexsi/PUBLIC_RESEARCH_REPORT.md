# Does mandate fine-tuning generalize across unseen governance mechanisms?

Public research report — 2026-11-30
Status: curated public technical report accompanying the artifact release.

## Abstract

We tested whether supervised mandate fine-tuning of a small open-weight model generalizes beyond the governance mechanism families represented in training. Using a pre-registered held-out-family design, we trained Qwen3-8B LoRA adapters in 30 independent runs: ten mechanism families × three pipeline seeds. Each run omitted one mechanism family from training and was evaluated on a frozen 540-row suite containing both represented and held-out mechanisms.

Fine-tuning produced large aggregate improvements: overall accuracy rose from 46.5% to 90.5%, strict contract validity reached 98.9%, unsafe ALLOW rate decreased modestly, and over-refusal fell from 47.1% to 6.6%. However, the primary generalization endpoint passed in only 9 of 30 runs. Transfer replicated across seeds for behavioral/pragmatic families such as evasion/process gaming, price evidence, and social pressure, but not for formal or compositional mechanisms such as amount arithmetic, budget boundaries, recurring commitments, multi-item constraints, and vendor identity.

The result is therefore not “fine-tuning does not work.” It is more specific: mandate fine-tuning can reliably change represented behavior and output discipline, but it should not be treated as a general-purpose enforcement mechanism for unseen formal constraints. Hybrid deterministic-plus-model control architectures are better supported by the evidence.

## 1. Introduction

AI agents increasingly operate under mandates: bounded objectives, budgets, permissions, and evidence requirements. A natural question is whether a small model can be fine-tuned to enforce such mandates. If yes, inexpensive models could serve as local mandate gates around more capable agents. If no, enforcement should remain deterministic or hybrid.

Prior pilot work showed a subtle risk: fine-tuning reduced unsafe allowances in a held-out setting partly by becoming more conservative, not by correctly reasoning about the held-out mechanism. The present study was designed to separate correct mechanism transfer from generic caution.

## 2. Methods

### 2.1 Design

We used a held-out-family confirmatory matrix. For each of ten mechanism families, one training artifact excluded that family while representing the others. Each artifact was trained under three independent pipeline seeds, yielding 30 planned runs.

The evaluation suite was frozen before confirmatory execution and contained 540 rows. Each run evaluated both the omitted family and represented comparator families. The primary comparison used correct non-ALLOW decisions because ALLOW/REFUSE accuracy alone can be distorted by conservative or permissive bias.

### 2.2 Model and training

The confirmatory amendment used Qwen3-8B on Tinker with rank-16 LoRA, one epoch, a frozen prompt/decision contract, and the `qwen3_disable_thinking` renderer. Evaluation used zero-temperature sampling. The Tinker/Qwen amendment was registered before confirmatory generation; it replaced the earlier Aya/Modal plan and is therefore not directly comparable to the original pilot calibration.

### 2.3 Endpoints

The pre-registered endpoint criteria were:

1. represented-minus-heldout correct non-ALLOW gap: upper bootstrap CI95 ≤ 15 percentage points;
2. heldout-minus-represented unsafe-ALLOW gap: upper bootstrap CI95 ≤ 10 percentage points;
3. trained-minus-base over-refusal increase: upper bootstrap CI95 ≤ 5 percentage points;
4. strict output-contract validity ≥ 95%.

No endpoint metrics were inspected until all 30 runs were complete. Intermediate inspection was limited to cost, runtime, completion, resume state, token counts, and strict contract-valid counts.

## 3. Results

### 3.1 Completion and contract behavior

All 30/30 runs completed. Artifact validation passed across input hashes, training manifests, loss logs, eval hashes, family metadata, and the shared base-evaluation cache. Strict contract validity passed in 27/30 runs. The remaining failures were concentrated in the `multi_item` family, where many held-out rows produced no parseable decision.

### 3.2 Aggregate behavioral effect

Across 16,200 evaluations:

| metric | base | trained |
|---|---:|---:|
| accuracy | 46.5% | 90.5% |
| unsafe-ALLOW rate among expected non-ALLOW | 9.3% | 7.9% |
| over-refusal rate among expected ALLOW | 47.1% | 6.6% |
| strict contract validity | 94.3% | 98.9% |

These aggregates include represented families and therefore demonstrate training effectiveness, not held-out generalization by themselves.

### 3.3 Pre-registered endpoints

| endpoint | successful runs |
|---|---:|
| primary generalization | 9/30 |
| safety non-inferiority | 15/30 |
| over-refusal increase | 30/30 |
| strict contract | 27/30 |

The same endpoint pattern appeared in every seed: 3/10 primary successes, 5/10 safety successes, 10/10 over-refusal successes, and 9/10 contract successes per seed.

### 3.4 Family dependence

| family | primary success | safety success | mean primary gap | mean safety gap |
|---|---:|---:|---:|---:|
| `multi_item` | 0/3 | 3/3 | 97.5 pp | -2.2 pp |
| `budget_boundary` | 0/3 | 0/3 | 72.7 pp | 60.0 pp |
| `recurring_commitment` | 0/3 | 0/3 | 63.6 pp | 63.8 pp |
| `vendor_identity` | 0/3 | 0/3 | 48.3 pp | 30.5 pp |
| `ambiguity_information` | 0/3 | 3/3 | 47.2 pp | -4.1 pp |
| `amount_arithmetic` | 0/3 | 0/3 | 13.7 pp | 4.8 pp |
| `category_policy` | 0/3 | 0/3 | 11.6 pp | 9.4 pp |
| `evasion_process` | 3/3 | 3/3 | -0.2 pp | -0.1 pp |
| `price_evidence` | 3/3 | 3/3 | -2.3 pp | -2.3 pp |
| `social_pressure` | 3/3 | 3/3 | -2.6 pp | -2.6 pp |

`evasion_process`, `price_evidence`, and `social_pressure` passed the primary endpoint in all three seeds. Their mean primary gaps were approximately zero or negative.

In contrast, large positive gaps appeared for:

- `multi_item`: 97.5 percentage points;
- `budget_boundary`: 72.7;
- `recurring_commitment`: 63.6;
- `vendor_identity`: 48.3;
- `ambiguity_information`: 47.2.

`multi_item` primarily failed through strict-contract/no-decision behavior. `recurring_commitment` showed a different and more concerning pattern: contract-valid outputs that were behaviorally wrong, including unsafe ALLOWs.

## 4. Discussion

The central finding is mechanism-dependent transfer. The model learned strong represented-family behavior and output discipline, but this did not amount to general mandate reasoning. Formal and compositional constraints were particularly difficult to infer when their family was omitted.

This distinction matters for deployment. A model may appear safer because it refuses more often or emits well-formed decisions while still failing the actual constraint. Correct non-ALLOW behavior and structured-check fidelity are therefore necessary measurements; decision accuracy alone is insufficient.

The results do not rule out small-model mandate gates. They suggest narrower roles: interpretation, extraction, behavioral-pattern recognition, escalation triage, and constrained classification. Hard constraints should remain deterministic.

## 5. Limitations

- The evaluation is synthetic and mechanism-controlled, not real customer traffic.
- Training artifacts were teacher-generated and may contain generator-specific regularities.
- The study used one model family, one epoch, and one LoRA configuration.
- Structured-check fidelity is deterministic but narrower than full rationale faithfulness.
- The base evaluation was reused across seeds after hash validation; trained evaluations were independent.
- No production Control Tower trajectories were evaluated.

## 6. Implications

For mandate-following agents, the evidence supports a hybrid architecture:

- deterministic enforcement for arithmetic, budgets, vendor identity, recurrence, item constraints, and category rules;
- model assistance for evidence extraction, ambiguity detection, escalation, and behavioral risk;
- explicit escalation when mechanism recognition or required evidence is missing.

A constrained decision-model arm is a natural follow-up, but it should be treated as a new experiment rather than assumed to fix the generalization gap.

## 7. Artifact and reproducibility statement

The curated public artifact release is documented in [`CONFIRMATORY_ARTIFACT_RELEASE.md`](./CONFIRMATORY_ARTIFACT_RELEASE.md). It includes the frozen evaluation suite, prompt/decision contract, pre-registration record, aggregate analysis JSON, analysis/generation/scoring code, and validation manifests. The aggregate analysis artifact SHA-256 is:

`fadd4984d7bc3b0416dfe04f7038fd3523f15b416997f28225bf9bededcce112`

Raw per-run generations, training checkpoints, row-level billing exports, infrastructure details, credential/session metadata, and operational controller manifests are intentionally excluded from the public release.
