# Tinker/Qwen confirmatory amendment — public summary

Date: 2026-11-29
Status: public summary of the pre-execution amendment. This file is a curated
release document, not a byte-identical copy of the private research record.
Operational credential, secret, artifact-volume, and controller details are
omitted deliberately.

## What changed

Before any confirmatory generation or endpoint-metric inspection, the primary
confirmatory execution arm was amended from the earlier Aya Expanse/Modal plan
to:

- model: `Qwen/Qwen3-8B`;
- platform: Tinker;
- adaptation: rank-16 LoRA;
- renderer: `qwen3_disable_thinking`;
- training regime: one epoch;
- evaluation decoding: zero-temperature sampling;
- maximum generation length: 800 tokens;
- evaluation artifact: `lexsi/colab/staging_confirmatory_v1/eval_suite_confirmatory_v1.jsonl`;
- prompt template: `lexsi/colab/staging/prompt_template.txt`.

The result is therefore evidence about Qwen3-8B under this Tinker/LoRA regime,
not evidence about the earlier Aya/Modal implementation. Pilot artifacts from
the earlier arm remain development evidence only.

## Frozen objects

Relevant SHA-256 digests:

```text
confirmatory eval suite:
1aef53f0bd546e5bfb251d9b37b833398d7e6d33587e30dec5fc7f80733370dd

prompt template:
5b600df7e97fdf6d0664d26e2922200710125cf0b3836aee6b0295e9747be2b5

Tinker harness:
bac9b4800129c1651b41e98a37912b0be494c5396302705935b41a157d9522d4

pre-registration record:
81fa38fcb524f8f31e685ae2335ed3562792af0f193074ff1be2f1cc56638cf0
```

The private byte-identical amendment record had SHA-256:

```text
dca4c343b2098c5e1c184869d6a7a88de273fc56de1c3b468338d444a6f92ff6
```

The private machine-readable amendment record had SHA-256:

```text
e7ecd1d5f9a1b8e254f32ab4438a8b39be8aff3bf0401369c64f4463daa70e34
```

## Execution-control rule

The control plane was required to be remote and recoverable so that laptop or
CLI failure could not abort orchestration. Control-plane implementation choice
was operational only: it could not alter training rows, evaluation rows, model,
renderer, LoRA settings, batching, optimizer schedule, decoding, scoring, seeds,
or endpoints. Checkpointing and resumable state were required after an initial
local-control-plane calibration failure produced no usable weights.

## Analysis gate

A development-only calibration gate was required before confirmatory execution.
During confirmatory execution, inspection was limited to completion, runtime,
cost, token counts, contract-valid counts, resume state, and artifact hashes.
Endpoint metrics were not inspected until all 30 planned runs were complete.
