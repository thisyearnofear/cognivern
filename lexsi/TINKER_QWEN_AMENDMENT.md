# Tinker/Qwen3-8B confirmatory amendment

This document records the execution-platform amendment for the Lexsi held-out-family confirmatory experiment. It is part of the private research record and must not be interpreted as a continuation of the originally frozen Aya/Modal arm.

## Decision

The active confirmatory arm is amended to:

- platform: Tinker
- model: `Qwen/Qwen3-8B`
- renderer: `qwen3_disable_thinking`
- training: Tinker LoRA, rank 16, one epoch
- evaluation: deterministic zero-temperature sampling through `lexsi/tinker_heldout.py`

The original Aya/Modal arm is not run as the primary confirmatory experiment. Its pilot and calibration artifacts remain development evidence only.

## Why the amendment is scientifically permissible

No confirmatory training generations, evaluation generations, or endpoint metrics exist yet. The amendment therefore occurs before the experiment is run and does not use confirmatory evidence to select the platform or model. Once the first confirmatory generation starts, the amended configuration is binding.

## Why Tinker

Tinker is no longer merely a low-level distributed-training API. Current capabilities materially reduce execution risk:

- high-level supervised-learning data/rendering utilities;
- explicit Qwen renderers, including direct-decision `qwen3_disable_thinking`;
- seeded LoRA initialization;
- managed sampler checkpoints with TTLs and export paths;
- deterministic sampling controls;
- session, checkpoint, and billing metadata;
- free checkpoint-storage capacity sufficient for this matrix;
- a decision-model recipe that may support a later constrained mandate-gate arm.

The account also has a large restricted compute grant. Nominal Tinker cost is therefore less important than cash cost, reproducibility, and engineering risk.

## Scientific non-equivalence

This amendment changes the claim. The result will be evidence about Qwen3-8B under Tinker LoRA, not about Aya Expanse 8B under Modal/HF PEFT. In particular:

- Tinker LoRA controls are coarser than the original PEFT configuration;
- optimizer/kernel numerics differ;
- Tinker eval concurrency is not equivalent to HF static padding batches;
- the measured Modal batch-noise floor does not transfer;
- prior Aya calibration metrics are not reused as Tinker calibration evidence.

## Binding implementation details

The machine-readable freeze is `lexsi/config/tinker_qwen_amendment_v1.json`. It pins:

- model and renderer;
- one-epoch cosine/AdamW training regime;
- rank-16 LoRA configuration and pipeline-seed rule;
- `LAST_ASSISTANT_MESSAGE` loss masking;
- greedy temperature-zero evaluation;
- max 800 new tokens;
- eval concurrency 16;
- per-row deterministic sampling seeds;
- unchanged prompt template and frozen confirmatory eval hashes;
- final-checkpoint/TTL policy;
- base-eval cache reuse rules;
- calibration gate and cost envelope.

## Calibration gate

Before any confirmatory matrix job, run one Tinker calibration job on development rows only:

- training artifact: regenerated `amount_arithmetic` calibration strict artifact for seed `20261130`;
- eval artifact: `lexsi/colab/staging_v4_powered/pilot_eval_demo50/eval_pilot_holdout_amount_arithmetic.jsonl` (140 rows).

Calibration may inspect development-row manipulation strength, contract validity, output lengths, runtime, session metadata, and billed credit cost. It must not inspect or generate against the frozen confirmatory eval artifact.

## Execution gate

After calibration, the matrix remains staged exactly as before:

1. all 10 held-out families for seed `20261201`;
2. inspect only cost, runtime, completion metadata, and contract-validity counts;
3. proceed to seeds `20261202` and `20261203` if operationally clean;
4. inspect endpoint metrics only in the locked analysis pass.

No model, renderer, prompt, seed, epoch, endpoint, or success-gate changes are permitted after confirmatory execution begins.
