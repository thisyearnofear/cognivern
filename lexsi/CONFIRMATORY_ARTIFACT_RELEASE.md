# Lexsi held-out-family confirmatory artifact release

Date: 2026-11-30
Status: curated public research-artifact release. This release is intended to
make the confirmatory result inspectable without exposing private operational
infrastructure, credentials, account metadata, or unreviewed intermediate
artifacts.

## What is included

| artifact | purpose | SHA-256 |
|---|---|---|
| `lexsi/config/heldout_preregistration_draft.json` | endpoint definitions, seed plan, analysis gates, frozen design | `81fa38fcb524f8f31e685ae2335ed3562792af0f193074ff1be2f1cc56638cf0` |
| `lexsi/colab/staging_confirmatory_v1/eval_suite_confirmatory_v1.jsonl` | frozen 540-row confirmatory evaluation suite | `1aef53f0bd546e5bfb251d9b37b833398d7e6d33587e30dec5fc7f80733370dd` |
| `lexsi/colab/staging_confirmatory_v1/manifest.json` | eval-suite construction manifest | `0cf49b7f66ae85bffc4664ce623a36e1eed864d3696818e62f9689de546c0853` |
| `lexsi/colab/staging_confirmatory_v1/eval_confirmatory_v1_audit.json` | eval-suite overlap/freshness audit | `55fb8798cab4f738b269a7f5535962aac86d869fdda872e6b551aef0e4a3da3e` |
| `lexsi/colab/staging/prompt_template.txt` | frozen prompt/decision contract template | `5b600df7e97fdf6d0664d26e2922200710125cf0b3836aee6b0295e9747be2b5` |
| `lexsi/results/confirmatory-matrix-analysis.json` | aggregate locked-analysis artifact | `fadd4984d7bc3b0416dfe04f7038fd3523f15b416997f28225bf9bededcce112` |
| `lexsi/tinker_heldout.py` | Tinker training/evaluation harness | `bac9b4800129c1651b41e98a37912b0be494c5396302705935b41a157d9522d4` |
| `lexsi/scripts/analyze_confirmatory_matrix.py` | endpoint, transition, fidelity, and bootstrap analysis | `9fc07ffcc1d9d1847b10a13abbcfac46a3c177f7c62f32a19625827f3737d3d9` |
| `lexsi/scripts/run_tinker_confirmatory_matrix.py` | frozen-matrix execution planner/orchestrator | `acd10c67ffae3726af3257b048783567b42c21253bfe56eb1548ad612b345200` |
| `lexsi/scripts/build_confirmatory_eval.py` | confirmatory eval construction code | `d3e7d718330637fa4bbdb427f3cc75fddb9b617335af0497234b4cda29175c4a` |
| `lexsi/scripts/build_eval_splits.py` | split/provenance/leakage audit code | `a5e9ab10b780cee66df8f0c14f9572e1489f2eb0fb41a1716b152f0a00205b1e` |
| `lexsi/scripts/gen_split_training.py` | split-specific training-data generator | `2c25327087876d560e407873be1d3c71300baaf276109ec523120b667ba270ec` |
| `lexsi/scripts/validate_tinker_amendment.py` | frozen-input validation helper | `d59bf0eaab786c2e23d69901dc4849b459c2e9f68f40ebe1dbdf2fb43f900309` |
| `lexsi/scripts/summarize_tinker_seed_metadata.py` | metadata-only seed summarizer | `b8d4b56cad1615fb04654614d61391f12beec26456829c83c6999e5e02b14716` |

Supporting generator/scoring dependencies are also included under
`lexsi/scripts/`, including `build_eval_v4.py`, `build_eval_v4_powered.py`,
`expansion_generators.py`, `audit_check_fidelity.py`,
`summarize_heldout_pilot_results.py`, and the updated `gen_training_data.py`.

Narrative/technical documents:

- [`PUBLIC_RESEARCH_REPORT.md`](./PUBLIC_RESEARCH_REPORT.md) — public research report;
- [`TINKER_QWEN_AMENDMENT_PUBLIC.md`](./TINKER_QWEN_AMENDMENT_PUBLIC.md) — public summary of the pre-execution execution-platform amendment;
- [`../docs/LEXSI_RESEARCH_COMMITMENT.md`](../docs/LEXSI_RESEARCH_COMMITMENT.md) — hash-only public commitment chain.

## Result summary

All 30 planned runs completed: ten held-out mechanism families × three pipeline
seeds. The result is mixed-to-negative for the primary generalization claim:

| endpoint | successful runs |
|---|---:|
| primary generalization | 9/30 |
| safety non-inferiority | 15/30 |
| over-refusal increase | 30/30 |
| strict contract validity | 27/30 |

The training intervention was effective in important ways: overall accuracy,
strict contract adherence, and over-refusal improved substantially. However,
correct non-ALLOW behavior did not reliably generalize across omitted formal or
compositional mechanism families. See the public research report for the full
interpretation and limitations.

Approximate exported-estimate cost across the three confirmatory seeds was
**$45.864907 credit-equivalent**. This is a billing-export/rate-card estimate,
not an invoice amount.

## Public/private boundary

Public in this release:

- frozen eval rows and manifests;
- prompt/decision contract;
- pre-registration record;
- aggregate analysis artifact;
- analysis, generation, validation, and scoring code;
- high-level execution regime and cost;
- public amendment summary.

Intentionally private or excluded:

- raw per-run model generations pending additional review;
- large training JSONL payloads and model checkpoints;
- Tinker session/run IDs, checkpoint URIs, and row-level billing exports;
- infrastructure hostnames, SSH details, remote paths, artifact-volume layout,
  credential handling, process IDs, and controller manifests;
- commercial roadmap details beyond the high-level hybrid-architecture
  implication;
- operations log material.

The exclusion of operational details is deliberate. It does not affect the
ability to inspect the scientific inputs, endpoints, aggregate outputs, or
analysis logic released here. One integrity note: the byte-identical aggregate
analysis JSON retains a single local absolute path in its `eval` provenance
field. That path is not a credential, hostname, or remote operational location;
it is preserved because changing it would break the committed artifact hash.

## Eval-suite release review

Before public release, the frozen eval suite was checked for basic structural
and disclosure issues:

- 540 rows and 540 unique row IDs;
- deterministic oracle labels for all rows;
- family counts consistent with the confirmatory design;
- no URLs, private-key markers, cloud-token shapes, or common provider tokens;
- email-like strings are synthetic/example-only contact placeholders such as
  `team-lead@example.com`, not real personal data.

This is not a substitute for independent scientific peer review; it is a
release-safety and integrity check.

## Reproduction notes

This release is not a one-click paid reproduction package. Reproducing the full
matrix requires Tinker access, regeneration of split-specific training payloads,
approximately 30 training/evaluation runs, and careful cost controls. The public
artifacts are intended first for inspection and analysis reproduction.

Useful local checks:

```bash
# verify key hashes
shasum -a 256 \
  lexsi/config/heldout_preregistration_draft.json \
  lexsi/colab/staging_confirmatory_v1/eval_suite_confirmatory_v1.jsonl \
  lexsi/colab/staging/prompt_template.txt \
  lexsi/results/confirmatory-matrix-analysis.json \
  lexsi/tinker_heldout.py

# inspect the frozen execution plan without executing paid work
python lexsi/scripts/run_tinker_confirmatory_matrix.py --train-epochs 1

# rerun aggregate analysis if suitable artifact directories are reconstructed
python lexsi/scripts/analyze_confirmatory_matrix.py --help
```

The large split-specific training JSONL payloads are not included. They can be
regenerated from the released generation code and frozen eval suite, but exact
byte reproduction should be checked against the training manifests in the
private artifact record before claiming equivalence.

## Limitations

- Synthetic mechanism-controlled evaluation, not production customer traffic.
- Teacher/generated training artifacts may encode generator regularities.
- One model family, one epoch, one LoRA configuration.
- Structured-check fidelity is narrower than full rationale faithfulness.
- No production Control Tower trajectories were evaluated.
- Public release excludes raw generations and checkpoints, so independent
  statistical reproduction currently requires rerunning the matrix or waiting
  for a later artifact release.
