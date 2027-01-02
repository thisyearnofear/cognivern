# X Layer × Pump.fun Post-Quantum Season — fit assessment

> Thin event doc per repo convention. Assessment written **2026-12-30**; this
> is not yet an entry commitment. Durable proof-rail design lives in
> [`GOVERNANCE_PROOFS.md`](./GOVERNANCE_PROOFS.md); program-selection
> rationale lives in [`HACKATHON_PIPELINE.md`](./HACKATHON_PIPELINE.md).
> Do not duplicate the whole rail design here.

## Decision

Cognivern is the strongest local candidate for the X Layer × Pump.fun
"Post-Quantum Season" hackathon. The recommended entry shape is:

> **Post-quantum mandate proofs for agentic spend** — governance decisions
> remain anchored on X Layer, but the evidence/policy commitment is signed
> with a post-quantum key and verified onchain through X Layer's precompile
> before the anchor is accepted.

This is a narrow upgrade to an existing trust boundary, not a new product
shape. The official event page now confirms that existing projects are
eligible, but only substantial new development completed during the event is
judged. It should still only become an active entry if the narrow technical
slice can be proven before the deadline.

## Rule and capability caveats

The official event page was re-checked on 2027-01-02 through the local Elcaro
retrieval boundary and allowed with low risk. Verified event facts:

- event window: **Dec 30 2026 – Jan 6 2027, 23:59 UTC**, fully online;
- official prize pool: **100,000 USDT** — 70k/20k/10k for first/second/third;
- winners are scheduled to be announced on **Jan 7 2027**;
- projects must be built on **X Layer mainnet** with a working build,
  reproducible verification steps, and transaction links or contract
  addresses;
- existing projects are eligible, but must complete substantial new
  development during the event and describe what was added; only work
  completed during the event is judged;
- a demo video is recommended, not required;
- entries can be updated through the registration form until the deadline;
- judging weights commercial viability, real user/onchain activity,
  post-quantum integration, and completeness/user experience;
- participants must be adults or legal entities and not restricted persons
  under the X Layer terms; winners may need identity/eligibility checks.

The earlier concern about existing-project eligibility is therefore resolved
in Cognivern's favor, but the in-window work boundary is strict. Do not
present pre-existing governance-proof work as new hackathon work.

The readable official X Layer release notes confirm the important technical
primitive: X Layer mainnet contracts can verify **ML-DSA-65** and
**SLH-DSA-SHA2-128s** signatures through precompiles activated in the v0.8.2
hardfork:

- ML-DSA-65 verification: `0x786c617965720000000000000000000000000100`
- SLH-DSA-SHA2-128s verification: `0x786c617965720000000000000000000000000101`

Source: <https://github.com/okx/xlayer-reth/releases/tag/v0.8.2>

Do not depend on consumer OKX Wallet post-quantum signing being generally
available. Ordinary externally owned accounts still transact through the
existing ECDSA path unless a separate smart-account/policy design is used.
The strongest buildable slice is therefore issuer/backend-signed evidence
verified inside a contract.

## Why Cognivern fits

1. **X Layer mainnet surface already exists.** `GovernanceProofV2` is deployed
   on X Layer mainnet chain `196` at
   `0xCDb7aD5dF5295C35cfd872Ee01eA01D51EC185c1`, marked active in
   [`../contracts/deployments/196.json`](../contracts/deployments/196.json),
   with backend anchoring already live.
2. **PQ addresses the real trust root.** The proof rail is append-only and
   non-upgradeable; the poster is currently the trust root for what gets
   anchored. Post-quantum evidence signatures harden that boundary rather than
   decorating an unrelated feature.
3. **The build does not require consumer wallet PQ support.** Cognivern's
   backend/issuer can sign canonical evidence artifacts using the X Layer SDK;
   the contract performs verification onchain.
4. **The commercial story is legible.** Bounded agent mandates, governed
   spend, evidence, and audit receipts are business infrastructure, not a
   cryptography demo in search of a use case.
5. **The scope can stay small.** Because `GovernanceProofV2` is deliberately
   non-upgradeable, the correct shape is a new PQ-aware proof contract rather
   than a risky migration.

## Proposed hackathon slice

Working title: **PQ-proofed agent mandates**.

1. Keep the existing mandate creation, policy evaluation, evidence bundle,
   and commitment canonicalization flow.
2. Generate or load a hackathon-scoped ML-DSA key through the official X Layer
   SDK. Document key custody and rotation; do not reuse an ECDSA posterior
   key as if it were PQ.
3. Sign the canonical evidence/policy commitment with ML-DSA-65.
4. Deploy a new `GovernanceProofPQ` contract on X Layer mainnet. For each
   submission it should:
   - receive the commitment metadata, PQ public key or key identifier, and
     signature;
   - call the ML-DSA verification precompile;
   - reject invalid or tampered signatures;
   - anchor only verified commitments and emit an explorer-verifiable event.
5. Extend the backend verifier path so the valid case and the tampered case
   are both reproducible.
6. Surface the verification outcome in the audit/proof UI with links to the
   X Layer explorer.
7. Only after that core path works, consider a non-transferable "PQ-verified
   mandate" badge. The badge is presentation layer, not the cryptographic
   proof.

## Demo sequence

1. Show a bounded mandate and a governed spend decision.
2. Show the canonical evidence/policy commitment.
3. Submit the valid ML-DSA signature; the contract accepts and anchors the
   proof.
4. Tamper with one evidence byte or use the wrong key; the same submission
   reverts or is rejected.
5. Show both outcomes from the UI/API plus explorer links.
6. Explain the migration story plainly: agents need authorization evidence
   that remains verifiable as ecosystems move away from ECDSA-only trust.

## Honesty boundaries

- PQ verification proves that a particular PQ key signed a particular message.
  It does **not** prove the evidence is true, the policy decision is correct,
  or the economic outcome happened.
- An SBT or badge is not inherently post-quantum; it can only represent a
  verification status if the underlying verification already happened.
- Mainnet transaction submission itself still uses the chain's existing
  transaction authorization path unless a separate account-design milestone is
  added. Frame the product as **post-quantum-verifiable evidence and migration
  readiness**, not as a fully quantum-proof wallet or chain account.
- Do not move meaningful funds for the demo. Contract deployment and a small
  number of proof transactions are enough.

## Pre-entry checklist

Before registering or publicly committing to the entry:

- inspect the registration form itself and prepare the required project
  overview, team information, target users, business model, post-quantum
  integration description, transaction links and contract addresses;
- define exactly what new work will be completed inside the event window so
  the submission does not overclaim pre-existing rail work;
- inspect the current official X Layer PQ SDK/package API and pin a vetted
  version rather than trusting search snippets;
- price mainnet deployment and proof transactions in OKB;
- decide the ML-DSA key custody story and where the public key fingerprint is
  shown;
- confirm this does not displace the higher-priority January deadlines already
  on the operator's calendar.

## Go / no-go gates

**Go** if the core accept/reject precompile path can be demonstrated by Jan 5
with enough time left for submission polish. Existing-project eligibility is
confirmed, provided the submission clearly isolates substantial new in-window
work.

**No-go** if the SDK/precompile path cannot produce a reproducible mainnet
accept/reject proof in time, if consumer wallet PQ signing becomes a de facto
requirement, or if the only viable submission would overclaim pre-existing
work rather than demonstrate a narrow new capability.

## Status log

- 2026-12-30 — fit assessment recorded; not entered.
- 2027-01-02 — official event page re-checked through the guarded retrieval
  boundary; existing-project eligibility confirmed, subject to substantial
  in-window development and honest separation of new work.
- 2027-01-02 — **feasibility spike PASSED.** The ML-DSA-65 precompile at
  `0x786c617965720000000000000000000000000100` is live on mainnet (activation
  block 79,227,000; verified past it). Read-only `eth_call` reproduction with
  `@noble/post-quantum` 0.7.1 (the exact version the official `xlayer-pqc` SDK
  pins): valid signature → `0x…01`; tampered message → `0x…00`; tampered
  signature → `0x…00`; wrong key → `0x…00`. Input format confirmed as
  EIP-8355-style `pubkey(1952) || signature(3309) || message`, empty FIPS 204
  context. No funds moved; spike artifacts at `~/Dev/xlayer-pq-spike`
  (uncommitted scratch). The Jan 5 go/no-go technical gate is met early; the
  remaining decision is whether the full in-window build (contract, backend
  signing path, UI, submission) is worth the 4-day budget.
