# Telegraph commercialization plan — decision assurance with receipts

> Durable plan for turning the Telegraph rail from hackathon evidence into a
> commercial product. This is not a submission document; it is the operating
> plan for what we build, measure, and sell next.

Buyer-facing packaging: [`TELEGRAPH_SUPPLIER_ASSURANCE_BRIEF.md`](./TELEGRAPH_SUPPLIER_ASSURANCE_BRIEF.md)
and the public `/supplier-assurance` evidence page. Outreach interview material is
local working material, not committed operating truth.

## Commercial thesis

Customers do not pay for another model call or another intelligence API. They
pay to make a consequential decision with less avoidable risk and with evidence
they can show to finance, compliance, auditors, or a customer.

The first commercial product is therefore **decision assurance as a paid
evidence service**:

```text
business decision → bounded mandate → specialist intelligence purchases
→ compliance/evidence gate → proceed / hold / reject
→ signed evidence bundle → cost and decision-quality report
```

Telegraph supplies independently ranked specialist intelligence. Cognivern
supplies the mandate, spend controls, evidence lineage, human-review boundary,
and commercial accounting. Neither side alone is the product; the product is
the governed decision.

## Current evidence status — 2026-12-03

- **Monad x402 payment rail:** proven on testnet with distinct payer/payee
  settlement (details below). This is sponsor-relevant payment evidence, not
  yet supplier-diligence quality evidence.
- **Paid assurance payload:** the Monad endpoint now returns a deterministic
  supplier-payment assurance decision artifact. It evaluates caller-supplied
  evidence for completeness, run/hash lineage, structural risk signals, and
  declared-policy outcome, then returns proceed/hold/reject with cost and
  consequence fields. It still does not purchase fresh intelligence,
  authenticate CRE/miner signatures, or execute the supplier payment.
- **Open-model diligence evidence executed:** `supplier-diligence-open-models.json`
  now covers all four canonical cases with attempted comparison rows across
  Qwen (`qwen4-max`), Gemini (`gemini-3.6-flash`), and Groq
  (`openai/gpt-oss-20b`). Measured cost was `$0.0600` specialist testnet x402
  plus `$0.00473625` observed successful model spend; model cost coverage is
  explicitly incomplete at 8/12 calls because all four Gemini direct baseline
  calls returned provider HTTP 503 high-demand errors. Those are explicit error
  rows, not successful zero-cost comparisons. In this matrix the governed
  outcomes were deterministic compliance/review gate outcomes rather than
  governed model synthesis: the run rejected the listed entity, held the other
  three, and did not proceed any payment. An initial same-day attempt failed
  closed because stale miner ids were unpriced; the fixture was rotated to
  currently priced active miners (`6161`, `4860`, `4471`) before the completed
  run.
- **Open-model collector hardened:** transient provider/network failures now
  support opt-in bounded retries (`DILIGENCE_MODEL_MAX_ATTEMPTS`, linear capped
  backoff, `Retry-After` awareness) and publish safe attempt/error-kind metadata.
  The default remains one attempt so an ambiguous paid model call is never
  duplicated without an explicit operator choice. A separately approved
  baseline-only Gemini supplement (`supplier-diligence-gemini-baseline-retry-20261203.json`,
  SHA-256 `ea4ac10f13caae25729e8dd587f2fb4b160880b73ac846c091f5c56de555aa5e`)
  exercised three bounded attempts for each canonical supplier case without any
  specialist/x402 repurchase. Gemini still returned explicit provider-server
  errors, so the artifact is negative reliability evidence, not a successful
  Gemini comparison.
- **Benchmark inputs broadened:** the fixed screening/policy benchmark now has
  five independently grounded cases — two positive sanctions controls, two
  fictional negative controls, and one zero-cost policy denial. Its provider
  summary accounting was corrected so per-provider planned/executed counts do
  not blend Telegraph and baseline rows.
- **Miner rotation compatibility implemented:** new supplier-payment evidence
  collection uses the active miner lineage (`6161`, `4860`, `4471`), while the
  Gate 2 executor accepts the immutable legacy lineage as a separate approved
  profile. Reports cannot mix profiles silently; both steps must validate as
  one coherent lineage.
- **Evidence diagnostics improved:** public risk signals now identify schema
  positions and missing positive-sufficiency requirements, such as
  `source_unavailable_at:payload.sanctions` or
  `incomplete_evidence_check:sanctions_check_missing_or_ambiguous`, without
  copying specialist payload values into artifacts.
- **Evidence-authenticity verification path implemented:** the deterministic
  MCP tool `verify_evidence_authenticity` verifies canonical bundle seals and
  recorder-created CRE artifact hashes/EIP-191 signatures, returning explicit
  trust levels from `caller_supplied_shape_only` through
  `trusted_signed_cre_artifact`. Signer trust remains caller-pinned policy;
  unsigned bundles are only hash-linked evidence, and miner/upstream truth is
  still not implied.
- **Fresh Siemens diagnostic chain executed:** a targeted no-model run first
  spent `$0.0200` testnet USDC and diagnosed the prior registry hold precisely
  as `source_unavailable_at:payload.cross_check`. Inspection showed the primary
  GLEIF registry evidence positively identified active Siemens; the unavailable
  field was an optional unsupported national cross-check profile, not an
  upstream outage. Evidence parsing was corrected narrowly, the second approved
  vendor-verification purchase completed cleanly for another `$0.0200`, and the
  combined `siemens-fresh-evidence-chain-20261203.json` artifact now records two
  structurally sufficient fresh specialist purchases for `$0.0400` total with
  zero model cost. CRE artifact hashes recompute, but the artifacts are
  unsigned, so the trust level is explicitly `unsigned_hash_linked_evidence`;
  no supplier payment was authorized or executed.
- **Tencent remains parallel-track:** support ticket `202612038694` is open;
  Hunyuan should be added to the same evidence matrix if service access is
  repaired. The submission should not remain blocked on it.

Reproduction command for the open-model live-run artifact (rerunning it spends
new specialist/model budget and requires fresh approval):

```bash
ts=$(date -u +%Y%m%dT%H%M%SZ)
pnpm exec tsx tooling/scripts/agents/telegraph-diligence.ts \
  --require-priced-models \
  --max-spend-usd 0.25 \
  --report-id supplier-diligence-open-models \
  --out ".artifacts/supplier-diligence-open-models-${ts}.json" \
  --markdown ".artifacts/supplier-diligence-open-models-${ts}.md" \
  --public-out src/frontend/public/evidence/diligence/supplier-diligence-open-models.json
```

## Monad x402 integration evidence

Implemented and live-smoke-tested: `GET /api/mcp/telegraph-verification/monad-x402` reports active configuration, and `POST /api/mcp/telegraph-verification/monad-x402/evidence` is wired through `@x402/express` exact-EVM payment middleware using the public Monad testnet facilitator (`https://x402-facilitator.molandak.org`), network `eip155:10143`, and Monad testnet USDC `0x534b2f3A21130d7a60830c2Df862319e593943A3`. An unpaid POST now returns x402 `402 Payment Required` with a `payment-required` header rather than evidence.

Production trust anchors for callers to pin out-of-band:

- EIP-191 evidence signer: `0x9af89f923eDA263de64f999031831f1Fb6d0372d`
- Monad x402 payee: `0x688441bA6a6952c039E0836eDB5B46db090aBc3B`

When a returned CRE attestation is verified through `verify_evidence_authenticity` with the signer above in `trustedSigners`, the trust level upgrades to `trusted_signed_cre_artifact`; without that caller pin it remains `signed_cre_artifact_untrusted_signer`.

The paid handler now returns a deterministic supplier-payment assurance artifact after x402 verification/settlement middleware passes. The artifact evaluates caller-supplied evidence for completeness, run/hash lineage, structural risk signals, and declared-policy outcome. It can proceed only when both sanctions screens are clear, registry and vendor-verification payloads are present and structurally sufficient, evidence lineage is complete, and any required human approval is present. Otherwise it holds or rejects. It never executes the supplier payment and does not claim to authenticate CRE records or miner signatures.

Two historical testnet artifacts are preserved:

- `src/frontend/public/evidence/diligence/monad-x402-smoke.json` — initial self-payment wiring proof, transaction `0xc08b5ca9041bcb671ecbd54eec5b6317cf593b8d217775f5f7b187b4193c42e8`.
- `src/frontend/public/evidence/diligence/monad-x402-distinct-payee-smoke.json` — stronger distinct payer/payee proof, transaction `0x36a50230cb95abb2ff2465bddbe3ed454da727581d5c2dbde6178235228ab94e`, payer `0x688441bA6a6952c039E0836eDB5B46db090aBc3B`, payee `0x189f9dfaFD6c326ac19382B71434e2BC566dD843`, amount `1000` atomic USDC (`$0.001` testnet), latency `741ms`, artifact SHA-256 `2d7f943d1e70234b95327058a19750c2ef9bce27cb7be0231885959bcab8af28`.

Those artifacts preserve the earlier plan-only response shape and therefore prove Monad x402 payment verification, settlement, and evidence release on testnet — not supplier-diligence quality. Two richer assurance artifacts are preserved separately:

- `src/frontend/public/evidence/diligence/monad-x402-supplier-payment-assurance.json` — fail-closed high-value control, transaction `0x2a3b848821cba8985f7085b3e518ff267ee3e0211e802240396defc3e47c0553`, amount `$0.001` testnet USDC, latency `849ms`, evidence hash `70b82d5e73fbad224494dd2fe19af9322243d7f13552247119f699a3b2b9db93`. It used historical paid Siemens compliant-call attestations, found complete evidence lineage, and held the `$48,000` payment as unapproved. The capture exposed a human-approval passthrough defect that is now fixed and tested.
- `src/frontend/public/evidence/diligence/monad-x402-supplier-payment-assurance-approved.json` — approved high-value proceed-path proof, transaction `0x0f048e9e25f19a9c5924977d87047cc15e23ba31eb8ec052b091c27a843ee9bc`, payer `0x688441bA6a6952c039E0836eDB5B46db090aBc3B`, payee `0x189f9dfaFD6c326ac19382B71434e2BC566dD843`, amount `$0.001` testnet USDC, latency `868ms`, evidence hash `fa9e0b6220201758cdb414edb135fbaa3e50239ae6fe82e3c7bd30fa70414308`, artifact SHA-256 `518a5611c0d17d39a477048c0176be9972190986b8637c6bf037f39c05613bfe`. It validated complete attestation lineage, accepted the referenced operator approval, and returned `proceed` / `eligible_not_executed` with `$0.04` historical specialist evidence cost. It did not execute the supplier payment.

Every paid evidence response (supplier-payment assurance or `mode: "task_verification"`) now also returns an `erc8004Feedback` block built by `buildErc8004FeedbackFromAssurance`: an outcome-scored `ReputationRegistry.giveFeedback` payload whose `feedbackHash` commits the artifact `evidenceHash`, with ready calldata when the caller supplies `erc8004AgentId`. `anchoredOnChain` stays `false` until the calldata is broadcast through `Erc8004Service.giveFeedback` — the bridge closes the loop (`x402 paid assurance → ERC-8004 on-chain reputation`) without claiming a transaction that has not happened. The same builder is exposed as the free `build_erc8004_reputation_feedback` MCP tool.


Fresh Siemens evidence artifacts:

- `src/frontend/public/evidence/diligence/supplier-diligence-siemens-diagnostic-20261203.json` — first targeted registry diagnostic, SHA-256 `d64a38817240fa9fcbb9844a0d4f5b5ac4894d24b0e3a19f687ac530a8e682f4`. Preserved unchanged as evidence of the original optional-cross-check false-positive hold.
- `src/frontend/public/evidence/diligence/siemens-vendor-verify-diagnostic-20261203.json` — second-step vendor-verification diagnostic, SHA-256 `7a27e3e4d36e612a270953a5a0f92d6fb0e7ccacfb05139f1155c402ff070bba`.
- `src/frontend/public/evidence/diligence/siemens-fresh-evidence-chain-20261203.json` — combined two-step fresh evidence chain, SHA-256 `38c84b03d337ba4ed05ba2d53af03b16bdb852ce4812183eb0c26db81eaead6a`, cost `$0.0400` testnet specialist spend, `evidence_complete_not_payment_authorized`, trust level `unsigned_hash_linked_evidence`.

## First wedge: Supplier Payment Assurance

The initial wedge is supplier onboarding and first-payment release, because
the current rail already demonstrates most of the mechanism.

**Buyer hypothesis:** procurement, finance operations, compliance, and agent
operators who need a defensible record before releasing a supplier payment.

**Input:** supplier name/type/country, payment amount and rail, mandate,
policy, and evidence budget.

**Output:** `proceed`, `hold`, or `reject`; the evidence purchased; the policy
or model responsible for the decision; run IDs and evidence hashes; model and
specialist cost; approval-inbox lineage when a human must review.

**Initial proof artifact:** `tooling/scripts/agents/telegraph-diligence.ts`
plus the canonical four-case fixture. The commercial report must include all
four cases — a listed entity, a registered-clear entity, an unregistered
entity, and an individual name-match — not only the convenient clear case.

**What must be true before selling:**

- all canonical cases execute end to end in one report;
- at least one live hosted model runs through the OpenAI-compatible path; for
  Tencent sponsor evidence, at least one Hunyuan model must run;
- model pricing is configured so cost accounting is not null;
- decision changes are reported directionally, not merely counted;
- evidence completeness and cost coverage are explicit;
- testnet/devnet state is unmistakable;
- no claim of legal compliance, production payments, or customer revenue is
  made unless literally true.

## Product ladder

| Product | Buyer | Proof required | Status |
| --- | --- | --- | --- |
| Supplier Payment Assurance report | Procurement / finance ops | Four-case evidence report, real model costs, decision-quality metrics, signed evidence links | In progress |
| Enterprise decision verification API | Agent builders / enterprise AI teams | `verify_task_result` MCP tool verifies a task result against required checks, cost caps, ground truth, and human approval, returning fail-closed correct / incorrect / incomplete / unverifiable verdicts with an EIP-191 signed CRE attestation | Implemented: free public MCP tool plus Monad x402 `task_verification` mode ($0.001) with signed evidence |
| Continuous enterprise intelligence | Operations / strategy teams | Risk circuit breaker: ChainGPT news webhook events are evaluated against an optional verified Telegraph signal — confirmed incidents auto-hold matching spend policies, cleared signals prevent false-alarm downtime, unverified critical alerts fail closed — with operator release via `POST /api/webhooks/holds/:policyId/release` and EIP-191 signed CRE attestations; also exposed as the `evaluate_risk_circuit_breaker` MCP tool | Circuit breaker implemented; the scheduled monitoring loop feeding it is not yet built |
| Agent commerce evaluation | ACP / agent-marketplace operators | Correct, incorrect, and incomplete purchased-job examples distinguished before acceptance | Conceptually adjacent; no ACP integration |
| Model-economy benchmark | AI platform/procurement teams | Public `/verify?mode=economy` Cost-Per-Verified-Answer leaderboard over `supplier-diligence-open-models.json` (4 cases, Qwen/Groq/Gemini): cost per correct governed decision, governed accuracy, baseline p95 latency, and pricing-coverage badges; errored providers can never rank above priced models | Shipped on the published 4-case run — 8/12 priced calls (Gemini 503 outage honestly disclosed with a bounded-retry supplement); ready to re-run for a 100%-priced live leaderboard |

## Proof standard for commercial claims

Every commercial artifact must state these fields explicitly:

1. **Decision and consequence** — what decision was made, what payment or
   action was governed, and what would have happened without intervention.
2. **Evidence completeness** — how many required evidence steps completed,
   which run IDs and hashes exist, and where evidence was missing.
3. **Cost accounting coverage** — how much specialist intelligence cost, how
   much model inference cost, and what fraction of rows are priced.
4. **Decision quality** — alone-vs-governed correctness, directional decision
   changes, incorrect-to-correct improvements, correct-to-incorrect
   regressions, holds, rejects, and escalations.
5. **Operational reliability** — latency, failure rate, unknown rate, and
   human-review rate.
6. **Economics** — customer price, intelligence cost, model cost, gross
   margin, repeat usage. Until a customer pays, these are hypotheses or
   rehearsals, never revenue claims.
7. **Environment** — testnet/devnet rehearsal, production-like staging, or
   production. Never blur these.

Terminology discipline:

- Say **controlled payment exposure**, not “prevented loss,” unless a real
  loss mechanism and counterfactual are proven.
- Say **paid miner assertion**, not independent compliance truth, unless the
  source is independently verifiable.
- Say **integration** only when the named ecosystem API or protocol was
  actually exercised. Generic compatibility is not integration.
- Say **commercial** only when a customer pays or agrees to pay. A governed
  rehearsal is not commercial traction.

## Thirty-day execution sequence

### Week 1 — make the Tencent enterprise-assurance evidence real

Engineering goals:

- document and test the Tencent Hunyuan OpenAI-compatible configuration;
- extend the diligence report with commercial KPIs and directional decision
  changes;
- run the full canonical four-case fixture once credentials and spend approval
  are available;
- include Hunyuan plus at least one baseline model;
- configure input/output token prices before the run;
- publish a redacted public artifact with all four cases.

Exit criteria:

- cost coverage is 100% for the models in the report;
- every case has an explicit proceed/hold/reject outcome and evidence state;
- the report distinguishes model decision, gate decision, and final decision;
- the artifact can be read by a buyer without understanding Telegraph internals.

#### Week 1 evidence-run runbook

Do not run this silently: the x402 specialist payments are testnet payments,
but Hunyuan/Qwen/Groq/Gemini model calls can incur real provider charges.
Run only after the operator approves the model providers, exact model ids,
prices, and spend ceiling.

1. Configure the workspace credential (`COGNIVERN_TOKEN` or
   `COGNIVERN_API_KEY`) and the comparison models. Tencent Hunyuan uses the
   OpenAI-compatible endpoint; do not hardcode a stale model id — copy the
   exact base URL, id, and current prices from the Tencent Cloud/TokenHub
   console. Newer models are migrating to TokenHub; the international and
   Guangzhou sites use different keys, so do not mix them:

   ```bash
   DILIGENCE_MODELS=hunyuan,qwen
   DILIGENCE_HUNYUAN_BASE_URL=https://tokenhub-intl.tencentcloudmaas.com/v1
   DILIGENCE_HUNYUAN_API_KEY=<tokenhub-or-hunyuan-key>
   DILIGENCE_HUNYUAN_MODEL=<exact-model-id-from-console>
   DILIGENCE_HUNYUAN_PROVIDER="Tencent Hunyuan"
   DILIGENCE_HUNYUAN_INPUT_USD_PER_MTOK=<current-console-input-price>
   DILIGENCE_HUNYUAN_OUTPUT_USD_PER_MTOK=<current-console-output-price>
   DILIGENCE_HUNYUAN_MAX_OUTPUT_TOKENS=1024
   ```

   TokenHub key creation is not sufficient by itself. The matching online
   inference service must be running; otherwise the API can return HTTP 402
   with code `401006` even when `GET /v1/models` lists the model as online.
   Tencent documents that Hunyuan free-trial claims or postpaid enablement can
   freeze account balance/credit (USD 30 for Hunyuan language models,
   refundable after termination). Treat quota claiming and postpaid enablement
   as operator-approved financial actions separate from the benchmark's small
   usage ceiling.

2. Dry-run the canonical fixture and inspect the planned compliant-call
   bodies:

   ```bash
   pnpm telegraph:diligence --dry-run --require-priced-models \
     --max-spend-usd 0.25
   ```

3. Run all four cases — do not use `--only registered-clear` for the
   commercial artifact — and write internal, Markdown, and public-redacted
   reports:

   ```bash
   ts=$(date -u +%Y%m%dT%H%M%SZ)
   pnpm telegraph:diligence --require-priced-models \
     --max-spend-usd 0.25 \
     --report-id supplier-diligence-hunyuan \
     --out ".artifacts/supplier-diligence-hunyuan-${ts}.json" \
     --markdown ".artifacts/supplier-diligence-hunyuan-${ts}.md" \
     --public-out src/frontend/public/evidence/diligence/supplier-diligence-hunyuan.json
   ```

4. Review the artifact before publishing:

   - `summary.run.costAccounting.coverageRatio` is `1`;
   - every compared model has non-null
     `unitEconomics.estimatedCostPerGovernedDecisionUsd`;
   - `summary.run.evidence.evidenceHashCoverageRatio` is high and every gap is
     explained;
   - incorrect-alone → correct-governed improvements and correct-alone →
     incorrect-governed regressions are both visible;
   - payment exposure is described as controlled exposure, not prevented loss;
   - no secret-bearing URL, provider key, raw payload, or unredacted error
     appears in the public report.

Artifact discipline:

- `supplier-diligence.json` is the immutable final one-case submission artifact
  cited by the Telegraph Season II submission hash; do not overwrite it.
- `supplier-diligence-20261124.json` is the preserved earlier multi-case
  iteration, useful as history but not the canonical commercial artifact.
- New commercial evidence must use a distinct report id and filename, such as
  `supplier-diligence-hunyuan.json`, so old evidence remains auditable and new
  proof can be compared without rewriting history.
- Only after the new artifact passes review should landing or `/telegraph`
  proof links point at it, and the final submission artifact must still remain
  available at its original id.

### Week 2 — package the paid pilot

Business goals:

- write a one-page pilot offer around Supplier Payment Assurance;
- use the public evidence report as the proof link;
- approach design-partner candidates in procurement, finance operations, and
  agent-infrastructure teams;
- ask for a real supplier/payment decision or a historical decision replay;
- measure willingness to pay before adding frontend surface area.

Pilot questions to answer:

- what decision volume justifies a subscription;
- whether per-report or per-decision pricing is more natural;
- whether buyers value sanctions/registry evidence, independent model
  verification, or audit evidence most;
- what evidence formats compliance teams require;
- whether a human-review queue is a feature or friction.

Draft pilot offer:

> **Supplier Payment Assurance pilot.** Give us five upcoming or historical
> supplier-payment decisions. For each one we purchase bounded specialist
> evidence, compare the model-alone answer with the evidence-governed decision,
> and return a proceed / hold / reject report with run IDs, evidence hashes,
> cost accounting, latency, and explicit uncertainty. You keep the evidence
> package even if you do not continue. Pilot success is measured by avoided
> manual review time, decision quality against your own outcome data, and
> whether your team would pay for the next ten decisions.

The offer is intentionally a service pilot, not a dashboard sale. The first
commercial question is whether the evidence changes decisions enough that a
buyer pays; frontend polish comes after that answer.

### Week 3 — package verification for agents

Build the reusable verification integration only after the evidence artifact
is credible. The first scaffold now exists as
`/api/mcp/telegraph-verification`: it exposes deterministic, non-paying tools
for model-outcome comparison, cost-per-verified-answer accounting, canonical
evidence hashing, explicit evidence-authenticity verification, and
non-executing payment-screening plans. That scaffold is intentionally safe: it
never purchases Telegraph intelligence, invokes an external evaluator, or
settles payment. The remaining product work is to add approval-aware paid
execution and one real distribution surface.

Candidate surfaces:

1. an MCP tool using the existing governance/MCP pattern;
2. an OpenClaw/Hermes-compatible plugin or skill;
3. a Virtuals ACP evaluator adapter if a concrete ACP partner or job appears.

Required capabilities:

- `verify_task_result` — correct / incorrect / incomplete / unverifiable;
- `purchase_checked_intelligence` — bounded purchase with receipts;
- `get_evidence_bundle` — hash-linked evidence retrieval with explicit trust
  level (`caller_supplied_shape_only`, `unsigned_hash_linked_evidence`,
  `signed_cre_artifact_untrusted_signer`, or `trusted_signed_cre_artifact`);
- `screen_before_payment` — pre-payment compliance gate;
- `compare_model_outcomes` — model-alone versus evidence-governed outcome.

Choose one distribution surface and finish it. Do not scatter across five
ecosystems with five half-integrations.

For payment-rail distribution, the current choice is **Monad x402**, not a
generic claim of x402 compatibility. Monad has an official x402 facilitator,
documented testnet/mainnet network identifiers, USDC support, and a direct fit
with machine-payment settlement. Virtuals ACP remains strategically relevant
because Cognivern is naturally an evaluator, but it requires registry, wallet,
builder-code, and job-lifecycle integration before it can be claimed. Build
the Monad x402 evidence surface first unless a concrete ACP partner/job
appears. The first implementation target is a small paid evidence endpoint
that returns a non-sensitive verification report only after Monad x402
verification/settlement succeeds; it must record payment proof, network,
asset, facilitator, cost, latency, and evidence hash without exposing payer
keys.

### Week 4 — prove the business economics

The first business-economics loop can be a rehearsal, but it must be labelled:

- a customer or agent requests a diligence report;
- the service purchases specialist intelligence;
- the service verifies and packages the result;
- the customer/agent pays through the selected payment rail;
- revenue, intelligence cost, model cost, gross margin, latency, and review
  time are recorded.

This is the difference between an interesting control plane and an actual
commercial intelligence business.

## Metrics that matter

North-star commercial metric: **paid decisions or verification reports that a
customer independently accepts as useful enough to purchase again.**

Supporting metrics:

- estimated unit cost per governed supplier decision;
- benchmark cost per governed model decision;
- cost per correct governed decision;
- evidence completeness rate;
- priced-cost coverage;
- incorrect-alone → correct-governed improvements;
- correct-alone → incorrect-governed regressions;
- human escalation rate;
- p95 end-to-end latency;
- specialist spend per decision;
- model spend per decision;
- payment exposure controlled;
- gross margin per report;
- repeat purchase rate;
- number of external parties reusing the verification surface.

## Immediate engineering queue

1. Add Hunyuan to the same evidence matrix only after Tencent support resolves
   ticket `202612038694`; do not enable postpaid merely to force the demo.
2. Extend the MCP verification scaffold with approval-aware paid evaluator
   execution after the report artifact is strong.
3. Collect lightweight design-partner validation for the Supplier Payment
   Assurance pilot before broadening frontend surface area.

## Non-goals for this phase

- No ByteDance creative generation until Seedance/Seedream access and a real
  creative workflow exist.
- No broad frontend build. Buyers need evidence and decisions, not another
  dashboard.
- No claim of production compliance coverage.
- No unsupported claims of Tencent, Virtuals, NVIDIA, Visa, Monad, OpenClaw,
  or Hermes integration.
- No autonomous release of meaningful production payments.
