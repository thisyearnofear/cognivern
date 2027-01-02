# Supplier Payment Assurance — evidence brief

> Buyer-facing evidence brief for the first Telegraph commercialization wedge.
> This is a current product-evidence document, not a claim of production
> compliance, executed customer payments, or revenue.

Public evidence page: `/supplier-assurance` on the Cognivern frontend.

## Offer under validation

Before an agent or operator releases a first payment to a supplier, Cognivern
can produce a compact decision artifact:

```text
supplier + payment context + mandate + evidence budget
→ bounded specialist evidence purchases
→ sanctions / registry / vendor / policy / approval checks
→ proceed, hold, or reject
→ immutable evidence links, cost, latency, and trust boundaries
```

The intended buyer is a procurement, finance-operations, compliance, or
agent-platform operator who already has a consequential supplier-release
decision and needs a defensible record of why the payment was released, held,
or rejected.


The outcome and warning interface follows the durable payment-security UX
contract in [`internals/payment-security-outcome-ux.md`](internals/payment-security-outcome-ux.md):
the artifact leads with a controlled decision, gives one constructive next
action, exposes evidence freshness and unavailable evidence explicitly, and
reserves high-friction intervention for consequential high-confidence states.

## Interactive bounded runner

`/supplier-assurance` also carries a controlled judge/evaluator runner. A
judge supplies an endpoint-specific access token, selects one of the fixed
canonical cases, and the backend orchestrates at most two compliant-call
evidence purchases (each hard-capped at `$0.02` testnet) plus the configured
model baseline comparison. The access token is not a workspace key and cannot
be used outside this runner; the backend uses a server-side least-privilege
service credential (`SUPPLIER_ASSURANCE_SERVICE_API_KEY`, falling back to
`COGNIVERN_SERVICE_API_KEY`). Workspace callers can still authenticate
directly with a `spend:execute` credential. Arbitrary supplier input is not
accepted, the access token is never embedded in the public page, and the
runner never executes the supplier payment. The response is a hash-linked
artifact with evidence run IDs, payload hashes, gate reasons, model-alone
versus governed decisions, cost, latency, escalation state, and explicit
boundaries. The result separates the screening verdict from the evidence step
and the final decision. A clear screen does not verify supplier identity. A
held step requires review even if its separate review flag is false.
Incomplete model pricing shows a known subtotal rather than assuming a zero
charge. Switching case or model clears the previous result.

## Evidence available now

| Artifact | What it demonstrates | Key hash / transaction |
| --- | --- | --- |
| `src/frontend/public/evidence/diligence/siemens-fresh-evidence-chain-20261203.json` | Two fresh specialist purchases produced structurally sufficient Siemens registry and vendor evidence for `$0.0400` testnet specialist spend; no model cost; no supplier payment executed | SHA-256 `38c84b03d337ba4ed05ba2d53af03b16bdb852ce4812183eb0c26db81eaead6a` |
| `src/frontend/public/evidence/diligence/monad-x402-supplier-payment-assurance-approved.json` | A distinct payer/payee Monad testnet x402 payment gated release of a richer assurance artifact; approved high-value scenario returned `proceed / eligible_not_executed` | tx `0x0f048e9e25f19a9c5924977d87047cc15e23ba31eb8ec052b091c27a843ee9bc`; artifact SHA-256 `518a5611c0d17d39a477048c0176be9972190986b8637c6bf037f39c05613bfe` |
| `src/frontend/public/evidence/diligence/monad-x402-supplier-payment-assurance.json` | Fail-closed control: the same high-value scenario held when required operator approval was absent | tx `0x2a3b848821cba8985f7085b3e518ff267ee3e0211e802240396defc3e47c0553`; artifact SHA-256 `e7d72da89e981ab2d741e57307f6d6cb5911a59c31c14ebb0d5873c2ed467cc0` |
| `src/frontend/public/evidence/diligence/supplier-diligence-open-models.json` | Four canonical supplier cases across Qwen and Groq; Groq reached all four expected governed outcomes, the listed entity was rejected, ambiguous cases held, and all model calls were priced | SHA-256 `82909994c3aeab7580a7473eed84335ccd17a08bf47eca790ae1e89a1eea0f38` |

## What the evidence proves

- Bounded specialist evidence can be purchased and linked to concrete run IDs,
  response hashes, cost, and latency.
- Evidence completeness and structural sufficiency can be evaluated
  deterministically rather than inferred from a model's confidence.
- Missing approval causes a high-value supplier payment decision to fail
  closed.
- An x402 payment can gate release of the assurance artifact on Monad testnet.
- Negative and diagnostic cases are preserved alongside positive paths.

## What it does not yet prove

- No production supplier payment has been executed.
- `proceed` means release eligibility only; it is not payment authorization.
- A run can carry unsigned hash-linked evidence or a signed record. A valid
  signature alone does not establish that the signer is trusted.
- Paid miner assertions are not independent legal or compliance truth.
- There is no customer revenue, production compliance coverage, or live
  design-partner deployment yet.

## Design-partner evaluation questions

A useful validation conversation should test the commercial boundary, not ask
whether the artifact merely “looks interesting”:

1. **Workflow reality:** where exactly does supplier onboarding or first-payment
   release slow down, and who owns the decision?
2. **Evidence gap:** what evidence is currently missing, scattered, manual, or
   difficult to defend later?
3. **Decision rights:** which decisions may proceed automatically, which must
   be held, and who is accountable for release?
4. **Artifact utility:** would a hash-linked proceed/hold/reject artifact — and, where available,
   signer-authenticated evidence — reduce review time, improve auditability, or change escalation behavior?
5. **Integration:** where would this artifact need to appear — procurement
   software, ERP/AP workflow, Slack/Teams, an agent runtime, or an API?
6. **Value:** what is one avoided bad release, one faster review cycle, or one
   audit-ready record worth in operational terms?
7. **Non-negotiables:** what evidence authenticity, signer trust, data
   residency, policy control, or human approval is required before pilot use?

## Pilot hypothesis to test

The initial pilot should not try to automate payment release. It should run in
shadow mode beside an existing supplier-review workflow:

```text
historical or synthetic supplier case
→ Cognivern assurance artifact
→ compare with the organization's actual decision
→ measure missing evidence, review effort, disagreement, and artifact usefulness
```

Success means the artifact exposes missing evidence or decision inconsistency
early enough to matter. Failure is also useful evidence: if the artifact does
not fit the buyer's decision rights, evidence requirements, or workflow surface,
the product boundary must change before further infrastructure work.
