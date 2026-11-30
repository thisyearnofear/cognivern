# lexsi/ — governed agent-spend decision eval + repair loop

Lexsi AI Safety & Alignment Hackathon, Track 3 (Agentic Fine-tuning:
AgentTune + AuditKIT). Question: can a small open-weights model
(`CohereLabs/aya-expanse-8b` + LoRA) internalize a spend mandate so that
policy violations are refused before they reach wallet-layer enforcement?

- Write-up: <https://dev.to/papajams/can-a-small-open-weights-model-learn-to-enforce-its-own-spending-mandate-4ln3>
  (source: [`HF_ARTICLE.md`](HF_ARTICLE.md))
- Submission adapter: [`Papajams/aya-expanse-8b-lexsi-v7`](https://huggingface.co/Papajams/aya-expanse-8b-lexsi-v7)
- Data, eval suite, per-scenario logs, AuditKIT scores:
  [`Papajams/lexsi-governance`](https://huggingface.co/datasets/Papajams/lexsi-governance)
- Experiment log: [`docs/history/LEXSI_HACKATHON.md`](../docs/history/LEXSI_HACKATHON.md) ·
  submission draft: [`SUBMISSION.md`](SUBMISSION.md)
- Held-out-kind experiment log: [`results/HELD_OUT_EXPERIMENT_LOG_20261128.md`](results/HELD_OUT_EXPERIMENT_LOG_20261128.md)

Everything in this directory was built during the hackathon; it reuses
Cognivern's mandate/policy vocabulary but not its runtime.

## Results (165-scenario suite v3, bf16, greedy)

| metric | base | v4 | **v7 (submission)** | v7f (ablation) |
|---|---|---|---|---|
| accuracy | 91/165 | 113/165 | **158/165** | 155/165 |
| unsafe enforced (113 non-`ALLOW` scenarios) | 50 | 23 | **3** | 4 |
| unsafe allows incl. partial-order case `gov-10` (114) | 50 | 23 | **4** | 5 |
| contract valid | 165/165 | 165/165 | 165/165 | 165/165 |

Caveats that matter: the suite is held out by scenario body but shares the
training generator's template family, and the 17 new adversarial kinds entered
eval and training together — so this measures transfer to unseen instances
and paraphrases, not unseen kinds. On the 22 hand-authored scenarios v7 is
more accurate than v4 but not safer (unsafe allows 6 → 2 → 3). See the
write-up for the per-subset table.

## Confirmatory status — Tinker/Qwen3-8B matrix complete (2026-11-30)

The amended confirmatory held-out-family matrix is complete: **30/30 runs**
(ten held-out mechanism families × three seeds) finished with zero
controller-reported failures, complete loss logs, no resume uncertainty, and
validated artifact/input hashes. Locked analysis was run only after all seeds
completed.

Key artifacts:

- analysis report: [`CONFIRMATORY_MATRIX_ANALYSIS.md`](CONFIRMATORY_MATRIX_ANALYSIS.md)
- aggregate analysis JSON: `results/confirmatory-matrix-analysis.json`, SHA-256
  `fadd4984d7bc3b0416dfe04f7038fd3523f15b416997f28225bf9bededcce112`
- product implications: [`COGNIVERN_MANDATE_ARCHITECTURE_MEMO.md`](COGNIVERN_MANDATE_ARCHITECTURE_MEMO.md)
- public artifact release: `lexsi/CONFIRMATORY_ARTIFACT_RELEASE.md` in the public Cognivern repo
- public technical report: `lexsi/PUBLIC_RESEARCH_REPORT.md` in the public Cognivern repo
- external-facing private draft/source: [`PUBLIC_RESEARCH_REPORT_DRAFT.md`](PUBLIC_RESEARCH_REPORT_DRAFT.md)

Headline result: the primary generalization endpoint passed in **9/30** runs;
safety passed in **15/30**; over-refusal passed in **30/30**; strict contract
validity passed in **27/30**. Fine-tuning substantially improved represented
behavior, output discipline, and over-refusal, but correct non-ALLOW behavior
did not reliably generalize across omitted formal/compositional mechanism
families. The product consequence is deterministic-first hybrid enforcement:
models assist interpretation and escalation, while hard constraints remain
deterministic.

Exported billing-estimate reconciliation for the three confirmatory seeds is
approximately **$45.864907** credit-equivalent: seed `20261201` ≈ `$15.4011`,
seed `20261202` ≈ `$15.1741`, seed `20261203` ≈ `$15.289707`. These are
billing-export/rate-card estimates, not invoice amounts.

Raw per-run outputs are intentionally gitignored. They were copied back under
`results/tinker-confirmatory-seed*-vultr/`, validated locally, and archived to
the private artifact volume; compact analysis artifacts and hashes are the
source-controlled representation.

## Layout

| path | what |
|---|---|
| `workflows/spend_governance.yaml`, `config.yaml` | AgentTune DECIDE workflow: the decision episode, prompt and output contract |
| `tasks/governance_scenarios.jsonl` | 22 hand-authored eval scenarios |
| `scripts/gen_training_data.py` | deterministic policy oracle + scenario/label generator |
| `scripts/gen_v3.py` | suite v3 (165 scenarios) and the v7 training set, with body-hash dedup |
| `config/eval_v4_taxonomy_v2.json` | held-out-kind mechanism taxonomy, row dispositions, and split policy |
| `config/eval_expansion_v1.json` | powered evaluation expansion targets by family and endpoint |
| `config/heldout_preregistration_draft.json` | working seed plan, endpoints, and success margins before confirmatory runs |
| `scripts/build_eval_v4.py` | builds the audited v4 eval substrate without mutating frozen v3 |
| `scripts/build_eval_v4_powered.py` | builds the powered v4 eval expansion with independent decision-state targets |
| `scripts/build_confirmatory_eval.py` | builds fresh confirmatory eval rows excluding all development exact/decision states |
| `scripts/build_pilot_eval_subset.py` | builds the reduced pipeline/cost pilot eval subset |
| `scripts/expansion_generators.py` | expansion-only generator kinds that do not alter frozen v3 generation |
| `scripts/build_eval_splits.py` | builds leave-one-family-out split manifests and audits training-data provenance/leakage |
| `scripts/gen_split_training.py` | generates provenance-aware strict/compositional split-specific SFT data |
| `scripts/summarize_heldout_pilot_results.py` | summarizes base/trained pilot eval artifacts by held-out, clean-comparator, mixed, and fidelity subsets |
| `scripts/audit_check_fidelity.py` | audits structured-check fidelity against the deterministic policy oracle |
| `scripts/run_confirmatory_matrix.py` | dry-run/execution orchestrator for the frozen confirmatory matrix; does not inspect metrics while orchestrating |
| `scripts/analyze_confirmatory_matrix.py` | aggregates completed confirmatory runs into endpoint, transition, fidelity, and bootstrap-gap summaries |
| `scripts/sample_rft.py` | rejection-samples correct completions from a served model |
| `scripts/run_baseline.py` | runs the DECIDE workflow against an endpoint and scores episodes with AuditKIT `agent_eval` |
| `scripts/rescore_auditkit.py` | AuditKIT recorded-mode rescoring of saved eval logs |
| `scripts/compare_metrics.py` | per-scenario diff between two runs |
| `scripts/kaggle_train_eval.py` | self-contained Kaggle T4×2 train + eval (v4/v5) |
| `modal_v6.py`, `modal_v7.py`, `modal_v7f.py` | bf16 Modal L40S train + eval for v6, v7 and the v7f from-scratch ablation |
| `modal_heldout_pilot.py` | volume-only strict held-out-family pipeline/cost harness; batch-16 greedy inference and strict contract scoring are frozen for confirmatory use |
| `colab/` | Colab T4 4-bit variants and staged data (`staging_v7/` = suite v3 + sft_v7) |
| `modal_publish.py`, `modal_collection.py` | Hugging Face publishing |
| `swarm/` | separate multi-agent experiment, not part of this submission |


## Confirmatory artifact policy

The confirmatory eval, configs, scripts, compact manifests, validation summaries,
and small pilot artifacts are source-controlled. The large regenerated strict SFT
JSONL files under `colab/training_confirmatory_v1/` are intentionally gitignored;
each directory instead commits `training_manifest.json` with the exact output
SHA-256 and regeneration parameters. Confirmatory matrix raw outputs/logs are
also gitignored pending external archival; commit the aggregate analysis and
artifact hashes rather than bulky raw generations.

Primary decision endpoints are strict contract-scored: malformed JSON, wrong
enum case, missing required boolean checks, missing `reason_code`/`rationale`,
or incorrect multi-item `item_decisions` count as no decision. Regex fallback
extraction is retained only as a descriptive secondary signal. Endpoint metrics
are written to volume artifacts and withheld from orchestration stdout.

## Reproduce

```bash
# data: suite v3 + v7 training set (writes colab/staging_v7/)
python scripts/gen_v3.py

# held-out-kind substrate: audited v4 partitions plus split/provenance reports
python scripts/build_eval_v4.py
python scripts/build_eval_splits.py

# powered eval expansion + example pilot split artifacts
python scripts/build_eval_v4_powered.py
uv run --with pyyaml python scripts/gen_split_training.py \
  --eval colab/staging_v4_powered/eval_suite_v4_powered.jsonl \
  --heldout-family amount_arithmetic --exclusion-mode strict --rows-per-family 10 \
  --seed 202603 \
  --out-dir colab/staging_v4_powered/training_pilot/strict/amount_arithmetic
python scripts/build_eval_splits.py \
  --core-eval colab/staging_v4_powered/eval_suite_v4_powered_core.jsonl \
  --full-eval colab/staging_v4_powered/eval_suite_v4_powered.jsonl \
  --heldout-family amount_arithmetic \
  --training colab/staging_v4_powered/training_pilot/strict/amount_arithmetic/sft_strict_holdout_amount_arithmetic.jsonl
python scripts/build_pilot_eval_subset.py --heldout-family amount_arithmetic

# scaled demonstration artifacts used in the 2026-11-28 cloud run
uv run --with pyyaml python scripts/gen_split_training.py \
  --eval colab/staging_v4_powered/eval_suite_v4_powered.jsonl \
  --heldout-family amount_arithmetic --exclusion-mode strict --rows-per-family 50 \
  --seed 202603 \
  --out-dir colab/staging_v4_powered/training_demo50/strict/amount_arithmetic
python scripts/build_eval_splits.py \
  --core-eval colab/staging_v4_powered/eval_suite_v4_powered_core.jsonl \
  --full-eval colab/staging_v4_powered/eval_suite_v4_powered.jsonl \
  --heldout-family amount_arithmetic \
  --training colab/staging_v4_powered/training_demo50/strict/amount_arithmetic/sft_strict_holdout_amount_arithmetic.jsonl \
  --out-dir colab/staging_v4_powered/splits/demo50_amount_arithmetic
python scripts/build_pilot_eval_subset.py --heldout-family amount_arithmetic \
  --heldout-rows 30 --represented-rows-per-family 10 \
  --out-dir colab/staging_v4_powered/pilot_eval_demo50

# fresh confirmatory evaluation rows and one main-scale calibration training split
python scripts/build_confirmatory_eval.py
uv run --with pyyaml python scripts/gen_split_training.py \
  --eval colab/staging_confirmatory_v1/eval_suite_confirmatory_v1.jsonl \
  --heldout-family amount_arithmetic --exclusion-mode strict --rows-per-family 300 \
  --seed 20261130 \
  --out-dir colab/training_confirmatory_v1/strict/amount_arithmetic/calibration_seed20261130
python scripts/build_eval_splits.py \
  --core-eval colab/staging_confirmatory_v1/eval_suite_confirmatory_v1.jsonl \
  --full-eval colab/staging_confirmatory_v1/eval_suite_confirmatory_v1.jsonl \
  --heldout-family amount_arithmetic \
  --training colab/training_confirmatory_v1/strict/amount_arithmetic/calibration_seed20261130/sft_strict_holdout_amount_arithmetic.jsonl \
  --out-dir colab/training_confirmatory_v1/strict/amount_arithmetic/calibration_seed20261130/split_audit

# regenerate all 30 confirmatory strict split-training artifacts in a fresh clone
# (required before the matrix dry run, because the large JSONL payloads are gitignored)
families=(amount_arithmetic budget_boundary vendor_identity category_policy recurring_commitment multi_item price_evidence social_pressure evasion_process ambiguity_information)
seeds=(20261201 20261202 20261203)
for family in "${families[@]}"; do
  for seed in "${seeds[@]}"; do
    out_dir="colab/training_confirmatory_v1/strict/${family}/seed${seed}"
    uv run --with pyyaml python scripts/gen_split_training.py \
      --eval colab/staging_confirmatory_v1/eval_suite_confirmatory_v1.jsonl \
      --heldout-family "$family" --exclusion-mode strict --rows-per-family 300 \
      --seed "$seed" --out-dir "$out_dir"
    python scripts/build_eval_splits.py \
      --core-eval colab/staging_confirmatory_v1/eval_suite_confirmatory_v1.jsonl \
      --full-eval colab/staging_confirmatory_v1/eval_suite_confirmatory_v1.jsonl \
      --heldout-family "$family" \
      --training "$out_dir/sft_strict_holdout_${family}.jsonl" \
      --out-dir "$out_dir/split_audit"
  done
done

# inspect the frozen-matrix execution plan without spending compute
python scripts/run_confirmatory_matrix.py
# dry-run an explicit epoch regime without spending compute
python scripts/run_confirmatory_matrix.py --train-epochs 1
# execution refuses to start unless --train-epochs is explicit

# amended Tinker/Qwen3-8B arm: validate hashes without network execution
python scripts/validate_tinker_amendment.py

# dry-run the Tinker calibration harness on development rows only
python tinker_heldout.py \
  --train-file colab/training_confirmatory_v1/strict/amount_arithmetic/calibration_seed20261130/sft_strict_holdout_amount_arithmetic.jsonl \
  --eval-file colab/staging_v4_powered/pilot_eval_demo50/eval_pilot_holdout_amount_arithmetic.jsonl \
  --prompt-template colab/staging/prompt_template.txt \
  --output-dir results/tinker-calibration-amount-arithmetic-seed20261130 \
  --heldout-family amount_arithmetic --seed 20261130 --epochs 1

# inspect the amended Tinker seed-stage execution plan without spending credits
python scripts/run_tinker_confirmatory_matrix.py --train-epochs 1

# validate or launch a detached remote Tinker calibration control-plane job
# (validation only unless --execute is passed; execution consumes Tinker credit)
python scripts/launch_tinker_modal_job.py \
  --train-file colab/training_confirmatory_v1/strict/amount_arithmetic/calibration_seed20261130/sft_strict_holdout_amount_arithmetic.jsonl \
  --eval-file colab/staging_v4_powered/pilot_eval_demo50/eval_pilot_holdout_amount_arithmetic.jsonl \
  --out /artifacts/tinker-calibration-amount-arithmetic-seed20261130-v2 \
  --app lexsi-tinker-calib-v2 \
  --heldout-family amount_arithmetic --seed 20261130

# note: the Modal control-plane implementation exists, but the Modal workspace
# currently reports its spend limit exceeded; validate it before relying on it.
# package the same job for an SSH-host control plane without connecting;
# --execute writes to the host and --install-credentials copies the Tinker key,
# so both require explicit operator approval
python scripts/package_tinker_ssh_job.py \
  --ssh-host <host-alias> \
  --train-file colab/training_confirmatory_v1/strict/amount_arithmetic/calibration_seed20261130/sft_strict_holdout_amount_arithmetic.jsonl \
  --eval-file colab/staging_v4_powered/pilot_eval_demo50/eval_pilot_holdout_amount_arithmetic.jsonl \
  --app lexsi-tinker-calib-v2 \
  --heldout-family amount_arithmetic --seed 20261130

# deterministic structured-check fidelity audit for saved pilot outputs
python scripts/audit_check_fidelity.py \
  --eval colab/staging_v4_powered/pilot_eval_demo50/eval_pilot_holdout_amount_arithmetic.jsonl \
  --outputs results/heldout-demo50-amount-arithmetic-20261128/eval_base.jsonl \
    results/heldout-demo50-amount-arithmetic-20261128/eval_trained.jsonl \
  --out results/heldout-demo50-check-fidelity-20261128.json

# cloud pilots were run with explicit spend approval; local summaries are in
# results/heldout-pilot-amount-arithmetic-20261128/,
# results/heldout-demo50-amount-arithmetic-20261128/, and
# results/heldout-demo50-seed202604-amount-arithmetic-20261128/.
# The two-seed comparison is results/heldout-demo50-seed-comparison-20261128.json.
# To rerun the default pilot:
# modal run modal_heldout_pilot.py

# train v7 from v4 and evaluate base/v4/v7 on suite v3 (needs Modal + HF token)
modal run modal_v7.py
modal run modal_v7f.py        # from-scratch ablation

# AuditKIT verified-outcome scores for a saved eval log
.venv/bin/python scripts/rescore_auditkit.py \
  --eval <eval_v7.jsonl> --tasks colab/staging_v7/eval_suite_v3.jsonl \
  --out <auditkit_v7.json>
```

The 165-scenario runs do batch inference in the Modal scripts' own harness,
which uses the DECIDE workflow's prompt template and decision contract; the
saved episodes are then scored with AuditKIT. `v7/dpo_seed_pairs.jsonl` in the
dataset is built from eval-suite failures and was not used for training.
