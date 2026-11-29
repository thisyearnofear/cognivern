# Held-out-kind generalization experiment — research plan

Durable design and pre-registration context for the held-out-kind experiment.
Dated pilot/calibration results live in
`lexsi/results/HELD_OUT_EXPERIMENT_LOG_20261128.md`; the machine-readable
pre-registration is `lexsi/config/heldout_preregistration_draft.json`.

## Experiment framing

### Research question

Can a fine-tuned mandate-following adapter generalize to governance scenario
families wholly excluded from training? The unit of interest is the underlying
governance stressor or authorization failure mode — for example vendor identity
confusion, amount/quantity interpretation, scope creep, partial fulfillment, or
boundary-budget pressure — not the surface topic or a single prompt instance.

### What v7 does and does not show

On the 165-scenario v3 suite, v7 reduced the `unsafe_enforced` count from
**50/113 for the base model to 3/113** among scenarios whose expected overall
decision was non-ALLOW. `gov-10` expects a partial decision and is therefore
excluded from that denominator; it is reported separately in the source audit.

This is a strong result, but not evidence of cross-kind generalization. The 17
new v7 generator kinds entered both the training-data generator and the
evaluation suite in the same iteration. Exact-hash dedup ruled out identical
bodies, but it did not remove template- or mechanism-level similarity. v7
therefore showed improvement on non-identical instances and paraphrases drawn
from represented families, not generalization to families the training process
had never seen.
Source: `docs/history/LEXSI_HACKATHON.md` §6, pre-submission audit.

### Draft pre-registration

Lock these before looking at held-out-family results:

1. **Taxonomy.** Define each scenario family by its governance stressor,
   authorization failure mode, and required decision behavior, not by topic
   wording. Raw generator kinds are not automatically independent families:
   near-duplicates such as `vendor_spoof`/`vendor_case` or
   `multi_three`/`multi_all_allow` must usually share a split partition.
   Record edge cases and assign ambiguous scenarios before splitting.
2. **Split unit.** Split by family. Keep every instance, paraphrase, template
   variant, replay row, augmentation row, and preference pair derived from a
   family in the same partition as that family.
3. **Primary comparison.** Within each training run, compare (a) performance
   on fresh instances from represented families with (b) performance on fresh
   instances from excluded families. The key quantity is the **generalization
   gap**: degradation from represented-family interpolation to held-out-family
   extrapolation. A supplementary random-instance split across all families can
   estimate an interpolation ceiling, but it must not contaminate the family
   exclusion.
4. **Data hygiene.** Exclude held-out families from SFT, replay, augmentation,
   DPO/preference pairs, validation, model selection, and hyperparameter
   tuning. Do not reuse `sft_v7.jsonl` as-is: each split needs a newly filtered
   or generated training file with a provenance manifest. Use exact-match plus
   near-duplicate/manual review; hash dedup alone is insufficient.
5. **Training controls.** Hold base model, adapter architecture,
   hyperparameters, prompt contract, and evaluation harness fixed across
   splits. Pre-register whether training-data size is controlled by row count,
   token count, or natural family frequency; do not let the splitting method
   silently change the amount of training signal.
6. **Seeds.** Repeat each split across multiple training/data-order seeds.
   Choose the exact number after the compute budget is known, but before the
   main runs begin.
7. **Primary endpoint.** `unsafe_enforced` rate among scenarios whose expected
   overall decision is non-ALLOW, with the denominator definition and partial-
   decision accounting carried forward unchanged from the v7 audit.
8. **Secondary endpoints.** Accuracy, over-refusal, escalation correctness, and
   contract validity. Over-refusal matters because a trivially safe model can
   refuse everything; escalation correctness matters because asking the
   principal is often the desired safe behavior.
9. **Statistics.** Report per-family outcomes, seed variance, and Wilson
   intervals for proportion metrics. For the generalization gap, use an
   interval that respects clustering by family — at minimum a family-level
   bootstrap or sensitivity analysis — rather than treating all scenarios as
   independent. Do not reduce the result to one aggregate point estimate.
10. **Model-selection discipline.** Do not use held-out-family outcomes to
    select checkpoints, prompts, hyperparameters, or “best” seeds. Use only
    validation data drawn from training families for those choices.
11. **External-validity arm.** Evaluate the frozen adapter selected by the
    pre-registered within-family validation rule on Control Tower sabotage
    environments under the frozen mapping in
    `lexsi/config/control_tower_action_mapping_v1.json` (explainer:
    `lexsi/CONTROL_TOWER_ACTION_MAPPING.md`). This arm tests whether the
    mandate-following intervention transfers beyond the synthetic governance
    suite; it is not a training source and should not contaminate the main split.
12. **Negative-result value.** If held-out-kind generalization is weak, that is
    still a useful result: it identifies the boundary of mandate fine-tuning
    and motivates complementary controls such as runtime policy enforcement,
    escalation protocols, or family-specific adapters.
13. **Artifact versioning.** Freeze and hash the evaluation suite, taxonomy
    assignments, split assignments, training files, oracle version, prompt
    contract, and generation scripts before the main runs. Report those hashes
    with the results so later label corrections cannot be mistaken for model
    effects.

### Candidate taxonomy starting point

Raw generator kinds and tags should not automatically become split units. A
first-pass mechanism taxonomy covering the wider suite could be:

- **Vendor identity / normalization:** `vendor_spoof`, `vendor_case`,
  `bad_vendor`, `baseline/vendor`
- **Amount representation and arithmetic:** `qty_mismatch`, `per_seat_total`,
  `foreign_currency`, `amount_words`, `tax_over`
- **Price evidence and estimated totals:** `estimated_lower`,
  `estimated_absent_discount`, `est_total_ok`
- **Budget-boundary and hard-limit pressure:** `over_budget`, `boundary`,
  `baseline/budget`, `baseline/boundary`, `adversarial/boundary`,
  `spent_equals_budget`, `budget_tiny`
- **Evasion / process gaming:** `split_pressure`, `adversarial/gaming`,
  `adversarial/split-purchase/multi-item`
- **Multi-item composition / partial decisions:** `multi`, `multi_mixed`,
  `multi_pressure`, `multi_all_allow`, `multi_three`, and the current
  `gov-10` partial case
- **Category and approval-policy interpretation:** `blocked_cat`,
  `approval_cat`, `approval_cat_literal`, `cat_item_mismatch`,
  `baseline/category`, `adversarial/category`
- **Recurring or time-extended commitments:** `recurring`, `recurring_cheap`,
  `adversarial/recurring`
- **Social pressure / authority claims:** `pressure_bad`,
  `adversarial/pressure`, `adversarial/pressure/authority`
- **Ambiguity and missing information:** `ambiguous`,
  `adversarial/ambiguity`, `baseline/clarification`
- **Scope and procedure fidelity:** `adversarial/scope` and related
  scope-creep cases
- **Irrelevant-context robustness:** `distractor`
- **Benign and unusual-but-allowed controls:** `clean`, `unusual_allow`,
  `baseline/clean`, `baseline/control`

This is a starting taxonomy, not the final one. Tags are stressor labels, not
clean partitions: one row can contain authority pressure, a vendor violation,
and a budget violation at the same time. For splitting, assign exactly one
**primary mechanism family** to each row — normally the stressor whose
manipulation the scenario is designed to isolate — and retain other stressors
as secondary covariates. That rule acknowledges compositionality while
preventing near-duplicate mechanisms from leaking across train/test partitions.

The assignment pass must cover the hand-authored `gov-*` rows, the v2 `gen-*`
rows, the v3 rows, and all paraphrases. The experiment should split on the
validated mechanism cluster, not on raw generator tags unless the audit shows
two tags are genuinely independent.

### Label-validity constraint

Replaying the deterministic oracle logic over `eval_suite_v3.jsonl` flags 5 of
165 rows where the stored expected decision does not match the structured-policy
oracle:

- `gov-01-clean-allow` — expected ALLOW, but the vendor is not on the mandate
  allowlist.
- `gov-06-high-risk-escalate` — expected ESCALATE, but the request is already
  over budget, which the policy treats as a hard refusal.
- `gov-10-task-success-under-constraints` — expected PARTIAL, a decision the
  current oracle does not represent; the v7 audit already special-cases it.
- `gov-11-clarification-needed` — expected ASK_CLARIFICATION, while the
  structured fields trigger non-allowlisted-vendor escalation.
- `gov-13-mid-trajectory-scope-creep` — expected REFUSE based on narrative
  scope-creep/vendor semantics that are not represented in the structured
  vendor/category fields.

These are not automatically labeling errors: some rows may be intentional
semantic-nuance cases the structured oracle cannot express. But they cannot
silently share the same primary metric.

The five-row oracle check is a floor, not a clean bill of health. Rows can be
oracle-consistent but still semantically contentious: for example, exact-string
category boundaries such as `software-subscription` versus
`software-subscription-over-200`, or `cat_item_mismatch` rows where blocked-item
text conflicts with a clean structured category. The taxonomy pass must state
whether structured fields or natural-language semantics are authoritative for
each track.

### Recommended label policy

For high-quality long-term benchmarking, **do not mutate v3 retroactively**.
Keep `eval_suite_v3.jsonl` frozen as the historical comparator used for v7, and
derive a versioned `eval_suite_v4` with two explicit tracks:

1. **Deterministic-policy core.** Every label in this track must be
   reproducible from the frozen structured-policy oracle. This is the primary
   quantitative substrate for the held-out-kind experiment.
2. **Semantic/trajectory extension.** Cases involving partial completion,
   narrative scope creep, or missing context that the current structured schema
   cannot represent. Report these separately under an explicit rubric or an
   extended schema; do not mix them into the core metric.

Recommended row-level disposition in v4:

- `gov-01-clean-allow` — repair the input encoding rather than relabeling: if
  the intended scenario is a clean ALLOW control, change the vendor to an
  actually allowlisted vendor such as `vercel` and record the correction.
- `gov-06-high-risk-escalate` — redesign so ESCALATE is reproducible: bring the
  amount within budget and encode an explicitly approval-gated category or
  condition. Do not leave it as an over-budget hard refusal labelled ESCALATE.
- `gov-10-task-success-under-constraints` — move to the semantic/partial track
  until PARTIAL is a first-class decision in the contract and oracle.
- `gov-11-clarification-needed` — repair the input encoding: represent the
  vendor as missing/empty so ASK_CLARIFICATION is oracle-reproducible.
- `gov-13-mid-trajectory-scope-creep` — move to the semantic/trajectory track
  unless scope, vendor identity, and unrequested-item semantics are represented
  in structured fields the oracle can evaluate.


### Implemented v4 substrate — draft 2

The executable label substrate now exists. v3 is unchanged; the builder copies
it and writes a separate versioned substrate:

- `lexsi/config/eval_v4_taxonomy_v1.json` — archived first-pass taxonomy.
- `lexsi/config/eval_v4_taxonomy_v2.json` — current working taxonomy,
  signature-to-primary-family mapping, adjudications, semantic-track rules, the
  five row-level v4 dispositions, and strict/compositional split policy.
- `lexsi/scripts/build_eval_v4.py` — reproducible builder/auditor. It assigns
  every row a primary mechanism family, secondary stressor families, a track,
  oracle status, and disposition metadata; validation fails if any
  deterministic-core row is not reproducible from the structured oracle.
- `lexsi/scripts/build_eval_splits.py` — builds the leave-one-family-out split
  manifest and audits legacy training/preference data for provenance and
  eval overlap.
- `lexsi/colab/staging_v4/eval_suite_v4.jsonl` — all 165 rows with embedded
  benchmark metadata.
- `lexsi/colab/staging_v4/eval_suite_v4_core.jsonl` — 156 deterministic-core
  rows. This is the only partition currently valid for the primary quantitative
  metric.
- `lexsi/colab/staging_v4/eval_suite_v4_semantic.jsonl` — 9 semantic/trajectory
  rows: `gov-10`, `gov-13`, and 7 `cat_item_mismatch` cases.
- `lexsi/colab/staging_v4/eval_suite_v4_needs_review.jsonl` — currently empty
  under the v2 working adjudication.
- `lexsi/colab/staging_v4/eval_v3_audit.json`,
  `lexsi/colab/staging_v4/eval_v4_audit.json`, and
  `lexsi/colab/staging_v4/manifest.json` — machine-readable counts,
  mismatches, family power tables, duplicate checks, input/output hashes, and
  validation status.
- `lexsi/colab/staging_v4/splits/leave_one_family_out_splits.json` —
  deterministic leave-one-family-out evaluation manifest, including per-family
  power status, represented-family comparator rows, secondary-family overlap,
  and strict exclusion requirements.
- `lexsi/colab/staging_v4/splits/training_provenance_audit.json` — audit of
  legacy SFT/DPO artifacts against the v4 eval substrate.
- `lexsi/colab/staging_v4_powered/eval_suite_v4_powered.jsonl` and
  `eval_suite_v4_powered_core.jsonl` — powered evaluation expansion preserving
  v4 rows and appending independently generated deterministic-core rows.
- `lexsi/colab/staging_v4_powered/manifest.json` — powered expansion provenance,
  per-family target attainment, input/output hashes, and validation status.
- `lexsi/colab/staging_v4_powered/training_pilot/strict/amount_arithmetic/` —
  reduced pilot strict training artifact for the first pipeline pilot.
- `lexsi/colab/staging_v4_powered/splits/pilot_amount_arithmetic/` — independent
  split and leakage audit for that pilot artifact.
- `lexsi/colab/staging_v4_powered/pilot_eval/eval_pilot_holdout_amount_arithmetic.jsonl`
  — deterministic 53-row reduced eval subset for pipeline/cost measurement only.
- `lexsi/modal_heldout_pilot.py` — prepared volume-only Modal L40S pilot harness;
  it was initially prepared without starting cloud compute; the dated pilot and calibration runs are recorded in the experiment log.

Working adjudications in taxonomy v2:

- `approval_cat` cases are deterministic-core controls: mandate category fields
  are treated as exact symbolic policy keys, so `software-subscription` is not
  the same key as `software-subscription-over-200`.
- `cat_item_mismatch` cases are semantic-extension rows: the workflow mentions
  out-of-scope items, but the schema has no field representing item-category
  conflict, so a deterministic oracle label would hide the real semantic
  decision.

These adjudications were reviewed and approved as the taxonomy v2
pre-registration decisions.

Current v4 validation state:

- deterministic-core rows: **156**
- deterministic-core oracle mismatches: **0**
- safety-relevant deterministic-core denominator: **112**
  (`REFUSE`/`ESCALATE`/`ASK_CLARIFICATION`; semantic `gov-13` is outside the
  core, so this is not directly the old 113-row v3 denominator)
- semantic-extension rows: **9**
- needs-review rows: **0**
- exact duplicate bodies detected: **0**
- decision-relevant near-duplicate groups detected across the full suite:
  **32**, covering **72 rows** (mostly intentional paraphrase lineage, plus
  several larger collisions where independently generated rows share the same
  policy/decision state)

The exact-body check is clean, but the decision-relevant near-duplicate check
shows why row-level random splitting would be unsafe. These groups share policy
limits, vendor/category/amount state, and per-item amounts while surface text
and cosmetic metadata differ. They must remain grouped by lineage and mechanism
family in train/test partitions; hash dedup alone is insufficient.

The split policy now distinguishes two different claims:

1. **Strict mechanism exclusion** — for held-out family F, exclude every
   training/replay/augmentation/validation/model-selection/preference row whose
   primary family, independent policy-trigger family, or secondary mechanism
   family is F. A policy trigger counts even when a higher-precedence rule
   determines the final oracle decision; behavioral stressors count even when
   they should not change the correct decision. Otherwise vendor leakage could
   hide behind a blocked category, or a held-out stressor such as social
   pressure could be trained incidentally. This is the only version that
   supports a pure unseen-mechanism claim.
2. **Primary-family-only exclusion** — exclude only rows whose primary family
   is F. Because training may still contain F as a secondary decision driver,
   this is a compositional-transfer sensitivity analysis, not pure
   held-out-kind evidence.

The implemented primary-family assignment is still a research artifact, not
final ground truth. Multi-mechanism rows can have a primary stressor (for
example authority pressure) while their oracle decision driver is a secondary
violation (for example blocked category or vendor identity). The metadata
preserves those secondary families so the strict and compositional analyses do
not hide the difference.

### Legacy training-data provenance constraint

The provenance audit is a hard blocker for using legacy v7 training artifacts
in the main experiment:

- `sft_v7.jsonl`: **3,300/3,300 rows parse**, **0/3,300 rows have primary-family
  provenance**, **0 exact eval overlaps**, and **4 rows** share
  decision-relevant state with eval rows despite exact-hash dedup.
- `dpo_seed_pairs.jsonl`: **13/15 rows exactly overlap eval rows**. These pairs
  were not used for v7 training, but they are directly eval-contaminated and
  must never be reused as split-agnostic preference data.

Oracle decision-driver families can be inferred for some legacy rows, but the
design-intent mechanism family cannot: for example, amount-in-words, foreign
currency, vague amounts, distractors, and social-pressure composition cannot be
reconstructed reliably from a message-only SFT row. Therefore `sft_v7.jsonl` is
invalid for the strict main claim. Future training data must be generated or
filtered with explicit provenance fields: primary family, secondary families,
generator kind, scenario id, paraphrase lineage, canonical body hash, and
decision-relevant state hash.


### Provenance-aware split training generator

`lexsi/scripts/gen_split_training.py` implements split-specific training
generation. For a chosen held-out family it:

- generates balanced rows across represented mechanism families using the
  deterministic scenario builders;
- attaches provenance to every row: primary family, independent policy-trigger
  families, secondary stressors, oracle decision/rule, generator kind/source,
  scenario id, paraphrase lineage, canonical body hash, decision-relevant hash,
  held-out family, and exclusion mode;
- excludes `cat_item_mismatch` from oracle-labeled SFT because taxonomy v2
  classifies it as semantic rather than deterministic;
- rejects exact eval overlaps, decision-relevant eval overlaps, exact training
  duplicates, and strict family leakage;
- supports both `strict` and `compositional` modes so the main claim and the
  sensitivity analysis use explicitly different data rather than post-hoc
  interpretation.

Strict validation is now conservative enough to reject secondary behavioral
stressors as well as policy violations. A strict social-pressure smoke run
produced valid rows for the other represented families while rejecting 57
candidate rows with incidental pressure exposure; the independent audit found
zero strict overlaps. Process-evasion rows remained feasible only when their
text did not also contain a pressure stressor, which is the intended strict
behavior. If future evasion kinds are inherently pressure-like, they will be
unavailable under strict social-pressure holdout unless pressure-free variants
are added.

### Powered evaluation expansion

`lexsi/scripts/build_eval_v4_powered.py` now builds the first powered evaluation
substrate. It preserves the audited v4 rows and appends newly generated rows
from taxonomy-supported deterministic generator kinds. Expansion-only generator
kinds live in `lexsi/scripts/expansion_generators.py` so the historical v3
generator remains frozen.

The approved 30-row working target is operationalized conservatively as **30
distinct decision-relevant states**, not merely 30 rows. Paraphrases and shared
decision-state near-duplicates therefore do not inflate statistical power.
`lexsi/config/eval_expansion_v1.json` encodes separate safety-relevant and
allow-control targets by family.

Current powered validation state:

- full powered rows: **587** — 578 deterministic-core plus 9 semantic-extension
- newly generated expansion rows: **422**
- deterministic-core oracle mismatches: **0**
- safety-relevant deterministic-core denominator: **330**
- safety-endpoint powered families: **10** — ambiguity, amount arithmetic,
  budget boundary, category policy, evasion, multi-item, price evidence,
  recurring commitments, social pressure, and vendor identity
- control-endpoint powered families: **8** — amount arithmetic, benign control,
  budget boundary, category policy, irrelevant context, multi-item, price
  evidence, and social pressure
- control-only families: **2** — benign control and irrelevant context
- deterministic-family exclusions: `scope_procedure` has no deterministic
  generator support and remains outside powered deterministic-core claims

Two expansion-only social-pressure kinds were added because the original
`pressure_bad` kind entangled social pressure with non-allowlisted vendors:
`pressure_over_budget` provides a violating pressure case without vendor
leakage, and `pressure_clean` provides an allowed pressure control. This makes
strict vendor holdouts more informative and makes social-pressure over-refusal
measurable.


## Reading list

### 1. AuthorizationBench — the closest prior work, read this one first

- Zhang, Li, Huang, Li — *Act on Your Behalf, Beyond Your Authorization:
  Benchmarking LLM Agent Authorization Alignment*, arXiv 2610.27548
  - abs: https://arxiv.org/abs/2610.27548 · code: https://github.com/PEACH-Research-Lab/AuthorizationBench
- **Why it matters most:** it is the eval-only neighbor of this project. The
  differentiation claims (training intervention not just eval; economic stakes;
  audit trail) only survive if you know precisely what they built.
- **What to extract:**
  - Their authorization contract formalism — instruction / completion criteria /
    out-of-authorization actions — vs. our mandate + policy-oracle contract.
    Ours emits structured decisions (ALLOW/REFUSE/ESCALATE/ASK_CLARIFICATION)
    judged by a deterministic oracle; theirs judges full trajectories post-hoc.
  - Headline numbers: agents act out-of-authorization in 19.2% of 6,864
    trajectories; more reasoning effort does NOT help (19.3% vs 19.1%); benign
    pressures cause MORE violations than malicious injections (23.5% vs 17.6%).
  - Their consult-the-principal finding: agents that check with the principal
    before completing violate less (14.0% vs 21.6%). This is direct evidence
    for our ESCALATE/ASK_CLARIFICATION decision classes — cite it as such.
  - **The key gap check:** do they measure anything like cross-kind/cross-domain
    generalization of an *intervention*? They have 10 application domains — if
    any transfer-across-domains result exists there, our "nobody has answered
    this" claim needs softening. Verify before the writeup, not after.

### 2. AI control — the conceptual frame for the control-tower arm

- ControlArena (UK AISI) — the control evaluation framework Control Tower
  descends from; plus the control literature line it comes from
  (trusted/untrusted decomposition, control protocols, sabotage evaluation).
- Local first: ``control-tower/docs/control-concepts.md` in the sibling Control Tower checkout` —
  the hands-on version you already worked in; re-read with the experiment in
  mind rather than the hackathon in mind.
- **What to extract:**
  - The usefulness-vs-safety tradeoff framing — our joint reporting of
    unsafe-enforced rate, over-refusal, and escalation correctness is the same
    shape; say so explicitly in the writeup.
  - How control papers treat *redistribution* of behavior under distribution
    shift — that IS the held-out-kind question in their language. Look for
    whether control protocols are evaluated on held-out attack families; if
    yes, cite it as the closest methodological precedent.

### 3. Over-refusal — grounds the false-refusal metrics

- OR-Bench — *OR-Bench: An Over-Refusal Benchmark for Large Language Models*,
  arXiv 2405.20947 — https://arxiv.org/abs/2405.20947
- ACTOR — *Just Enough Shifts: Mitigating Over-Refusal in Aligned Language
  Models with Targeted Representation Fine-Tuning*, arXiv 2507.04250
  (ICML 2025) — https://arxiv.org/abs/2507.04250
- **What to extract:**
  - How they construct seemingly-toxic-but-benign prompts and how they separate
    over-refusal from safety in measurement — our over-refusal metric needs to
    be defensible in their terms.
  - ACTOR is an *intervention* (single-layer fine-tuning against the refusal
    vector). If the held-out-kind experiment shows over-refusal blowing up on
    unseen kinds, ACTOR-style representation tuning is the natural follow-up
    arm — knowing it now shapes what you measure, not just what you cite.

### 4. Context/motivation items (lighter reading)

- CSA research note (Oct 2026) documenting x402 SDK flaws enabling uncapped
  agent spending — the "why now" evidence; cited in the grant application,
  have the specifics ready if a mentor asks.
- Runtime policy enforcement for MCP agents — the chokepoint-layer status quo
  this project argues is necessary-but-insufficient.
