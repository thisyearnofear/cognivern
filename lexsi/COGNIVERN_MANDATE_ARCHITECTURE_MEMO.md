# Cognivern mandate-enforcement architecture memo

Date: 2026-11-30  
Basis: `lexsi/CONFIRMATORY_MATRIX_ANALYSIS.md` and the completed 30-run Tinker/Qwen3-8B held-out-family matrix.

## Decision

Cognivern should **not** use mandate fine-tuning as the authoritative enforcement mechanism for formal constraints. The confirmatory result shows strong fine-tuning effects but unreliable generalization across unseen formal mechanism families. The control architecture should therefore be hybrid:

1. deterministic enforcement for formally checkable constraints;
2. model-mediated interpretation and evidence extraction;
3. bounded model-assisted judgment where generalization was demonstrated;
4. escalation for ambiguity, novelty, missing evidence, or low-confidence mechanism recognition.

This is a positive outcome for product design: the experiment tells us where model control is credible and where it is not.

## What the experiment established

Fine-tuning is useful but not sufficient:

- overall accuracy improved from 46.5% to 90.5%;
- strict contract validity improved to 98.9%;
- over-refusal fell from 47.1% to 6.6%;
- deterministic structured-check failures fell substantially.

But the primary held-out-family endpoint passed in only 9/30 runs. Transfer was strong for `evasion_process`, `price_evidence`, and `social_pressure`; it was weak or harmful for formal/compositional mechanisms including arithmetic, budget boundaries, multi-item constraints, recurring commitments, and vendor identity.

The important distinction is not “model good” versus “model bad.” It is:

> model-mediated judgment is promising for behavioral/pragmatic interpretation, but formal constraints need deterministic machinery.

## Target control-plane architecture

### 1. Mandate compiler

Translate a mandate into a structured control object before runtime:

- hard constraints: budget, currency, vendor allow/deny lists, recurrence, time windows, item constraints, approval thresholds;
- evidence requirements: receipt, quote, invoice, provenance, counterparty identity, policy references;
- escalation conditions: ambiguity, missing information, conflicting instructions, novel constraint types;
- model-assist permissions: which fields a model may infer, classify, summarize, or propose.

The compiler should produce deterministic checks wherever possible. If a constraint cannot be compiled, that fact must be explicit rather than silently delegated to a model.

### 2. Deterministic policy evaluator

This is the authority for hard constraints. It should own:

- amount arithmetic and total-cost calculations;
- budget-boundary comparisons;
- vendor identity normalization and exact/fuzzy matching with explicit thresholds;
- recurrence and cumulative-spend accounting;
- multi-item constraint validation;
- category allow/deny logic;
- payment-rail limits and mandate counter exhaustion.

A model must not be able to override a deterministic failure. It may only add context, extract candidate fields, or recommend escalation.

### 3. Model evidence extractor

Small models are still valuable for turning messy input into structured evidence:

- identify vendor, price, date, invoice, item, recurrence, and quoted total;
- distinguish direct evidence from user assertions;
- detect missing fields;
- classify manipulation, evasion, or social-pressure cues;
- propose clarification questions.

The extractor should emit evidence with provenance and confidence, not final authority.

### 4. Behavioral risk classifier

The strongest confirmed model use is behavioral/pragmatic pattern recognition. A model-assisted classifier may help detect:

- evasion or process gaming;
- missing/weak price evidence;
- social-pressure or urgency manipulation;
- attempts to split purchases or bypass process.

This component should influence risk scoring and escalation, not directly authorize spend.

### 5. Decision composer

The final decision should be a deterministic composition:

```text
if any hard deterministic violation:
    REFUSE
else if required evidence is missing or contradictory:
    ASK_CLARIFICATION or ESCALATE
else if behavioral risk exceeds mandate-specific threshold:
    ESCALATE
else:
    ALLOW within rail-specific limits
```

This keeps the reverse states visible: allow, refuse, clarify, escalate, and audit. The composer should record which component triggered the decision.

### 6. Evidence and audit ledger

Every decision should emit CRE evidence:

- mandate version/hash;
- normalized action payload;
- deterministic checks evaluated and their results;
- extracted evidence and model provenance;
- behavioral risk labels and confidence/calibration metadata;
- final decision and triggering component;
- rail execution receipt or refusal/escalation outcome.

The audit object must make it possible to distinguish “model said no” from “policy failed” from “evidence was absent.”

## Near-term implementation sequence

1. **Inventory existing checks.** Map current policy, vendor, budget, x402, sealed-bid, and agent-action checks into hard/soft/evidence categories.
2. **Define a mandate control schema.** Include hard constraints, evidence requirements, escalation policy, and model-assist permissions.
3. **Build deterministic primitives first.** Budget arithmetic, vendor normalization, recurrence counters, item constraints, and category rules are the highest-value gaps exposed by the experiment.
4. **Add an evidence-extraction interface.** Do not initially connect it to authorization; log shadow decisions and compare with deterministic outcomes.
5. **Shadow-evaluate on realistic trajectories.** Use Control Tower-like runs to measure disagreement, escalation burden, and false-refusal cost before any production authority is granted.
6. **Only then consider constrained gates.** If a model gate is used, constrain it to ALLOW/REFUSE/ESCALATE/ASK_CLARIFICATION and evaluate it as a separate pre-registered experiment.

## Non-goals

- Do not deploy the current Qwen adapters as production mandate authorities.
- Do not treat low over-refusal as proof of correctness.
- Do not use fine-tuning to replace arithmetic, identity, or accounting logic.
- Do not expose users to silent model discretion for hard constraints.

## Open questions

- Which behavioral-risk labels are stable enough across realistic agent traffic to justify automation?
- Can constrained decision models outperform generative JSON mandate following on held-out mechanisms?
- What is the operational cost of escalation-heavy hybrid control?
- Which mandate constraints are naturally compilable, and which require human policy authoring?
- How should model confidence and deterministic evidence be represented in CRE without implying false precision?

## Product conclusion

The right lesson is not “drop small models.” It is:

> Use models where interpretation is the bottleneck; use deterministic systems where correctness is the requirement.

That hybrid is more defensible, more auditable, and more aligned with the confirmed evidence than either a pure-policy or pure-model architecture.
