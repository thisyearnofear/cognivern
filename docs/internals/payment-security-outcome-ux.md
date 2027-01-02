# Payment-security outcome and warning UX

Status: **durable design decision** as of 2 January 2027. This document turns
payment-security research into the output and interface contract for Supplier
Payment Assurance and the Telegraph payment-risk miners. It is not a claim that
the current prototype is production-ready or that simulation evidence is a
guarantee.

## Decision

Cognivern payment-security surfaces should optimize for a small number of
consequential decisions, not maximal warning volume:

1. show the **operational outcome first** — proceed/eligible, hold, or reject;
2. provide **one constructive next action** beside the outcome;
3. expose **why** through concise human-readable reasons, then progressive
   technical detail;
4. expose evidence provenance, cost, freshness and uncertainty as first-class
   facts;
5. fail closed when required evidence is unavailable; unavailable evidence is
   never rendered as clean evidence;
6. reserve blocking or high-friction warnings for high-confidence/high-impact
   states, and use lower-friction disclosure for incomplete or advisory states;
7. for signing and payment-destination risks, make asset, recipient, spender,
   allowance and permission effects concrete rather than relying on a generic
   “risky transaction” label;
8. if simulation is added, label it as contingent evidence rather than truth.

## Why the wedge is real

Payment redirection and signing abuse are high-frequency, high-severity
problems with poor recovery after execution.

- The FBI IC3 2024 report recorded **21,442 business-email-compromise
  complaints** and about **$2.77B** in reported losses; IC3 also reports nearly
  **$8.5B** in BEC losses across 2022–2024.
  <https://www.ic3.gov/AnnualReport/Reports/2024_IC3Report.pdf>
- The 2025 AFP Payments Fraud and Control Survey found **79%** of organizations
  experienced attempted or actual payments fraud in 2024. BEC remained the top
  avenue at **63%**; vendor-imposter fraud rose to **45%**; invoice fraud rose
  to **24%** from 14%; only **22%** of organizations recovered at least 75% of
  lost funds, down from 41%.
  <https://www.financialprofessionals.org/about/learn-more/press-releases/Details/survey-79-percent-of-organizations-were-victims-of-attempted-or-actual-payments-fraud-activity-in-2024>
- Chainalysis estimated at least **$374M** suspected stolen through approval
  phishing in 2023. Approval phishing works because a signature can create
  standing spending authority without another transfer signature.
  <https://www.chainalysis.com/blog/approval-phishing-cryptocurrency-scams-2023/>
- Scam Sniffer estimated approximately **$494M** lost to wallet drainers in
  2024 across about 332,000 victim addresses, with major use of Permit-style
  signatures and ownership/permission-changing signatures.
  <https://drops.scamsniffer.io/scam-sniffer-2024-web3-phishing-attacks-wallet-drainers-drain-494-million/>

Implication: the first-payment/vendor-impersonation case is not a contrived
demo. Pre-execution evidence and intervention are commercially meaningful
because post-execution recovery is unreliable.

## What good outcomes look like

The output contract should be stable enough for both humans and agents:

| Field | Purpose | Product rule |
| --- | --- | --- |
| `decision` / `recommendation` | operational answer | use a small controlled vocabulary: proceed/hold/reject or sign/caution/reject |
| `risk_level` / severity | urgency and friction calibration | do not let a low-confidence source create a critical result by itself |
| `primary_reason` / `summary` | plain-language cause | say what is wrong in user terms, not only a code |
| `signals` | inspectable evidence | include severity, source, detail and ideally timestamps/source state |
| `next_action` | recovery path | one constructive action, specific to the dominant risk |
| `evidence_state` | completeness | distinguish clear, unavailable, stale, conflicting and not-applicable evidence |
| `as_of` / freshness | point-in-time boundary | show when evidence was produced and when it must be rechecked |
| `boundary` | non-claims | state what the artifact does not prove |
| cost/latency/hash | accountability | preserve auditability without overwhelming the main decision view |
| state/allowance diffs | concrete effect | when available, show asset movements and permission changes in human terms |

The miner service already emits controlled recommendations, risk levels,
signals, summaries, exact scored fields and `as_of`. The product artifact
already carries cost, lineage, signer state, hashes and explicit boundaries.
The missing primitive was a structured, visible next action; that has now been
added to the supplier-assurance UI and as an additive payment-risk API field.

## UX evidence and design implications

### 1. Fewer decisions, simpler correct action, consistent decision making

NIST’s security-fatigue work recommends limiting the number of security
decisions users must make, making the right action simple, and designing for
consistent decision making. Users experiencing fatigue report resignation,
loss of control, fatalism, risk minimization and decision avoidance.
<https://www.nist.gov/news-events/news/2016/10/security-fatigue-can-cause-computer-users-feel-hopeless-and-act-recklessly>
<https://csrc.nist.gov/pubs/journal/2016/09/security-fatigue/final>

Implication: do not create a warning feed. Cognivern should make the policy
decision itself where possible, ask a person only when human evidence or
authority is genuinely missing, and keep the same outcome vocabulary across
surfaces.

### 2. Error and warning copy must be actionable

Nielsen Norman Group’s error-message guidance says severe blockers deserve
stronger interruption than advisory states; copy should be human-readable,
precise, constructive and non-blaming. Generic “an error occurred” messages are
insufficient.
<https://www.nngroup.com/articles/error-message-guidelines/>

Implication: every hold/reject needs a specific next action. “Held” alone is
not enough. Good examples: obtain a second independent sanctions screen;
confirm or dismiss a possible match with independent identifiers; do not sign
standing permission; recopy and verify the full recipient address.

### 3. Security UX is a product responsibility, not user diligence theater

CISA’s Secure by Design principles put security outcomes on the manufacturer,
and Microsoft’s Secure by Design UX toolkit emphasizes secure defaults,
intuitive warnings and measurable user success on security-critical tasks.
<https://www.cisa.gov/securebydesign>
<https://microsoft.design/articles/secure-by-design-a-ux-toolkit/>

Implication: the burden should not be “the operator should have noticed a hex
string.” Cognivern should make safe behavior the default: bounded evidence,
bounded spending, fail-closed release, no hidden execution, and clear escalation.

### 4. Approval risk needs concrete permission semantics

OWASP’s smart-contract UX guidance treats unlimited/open-ended approvals as a
core approval-phishing drain mechanism. It recommends granular and time-limited
approvals, visible expiration/scope, and discoverable revocation paths. It also
emphasizes human-readable EIP-712 signature review: spender, value, deadline,
verifying contract and chain.
<https://scs.owasp.org/handbooks/09-ux-security/part3-best-practices/>
<https://scs.owasp.org/handbooks/09-ux-security/part2-ux-security-scoring-matrix/>

Implication: signing-risk output should prefer messages like “grants unlimited
USDC spending permission to 0x…” over “dangerous approval.” Future UI should
render spender, asset, amount, duration and revocation path explicitly.

### 5. Calibrated active interventions outperform passive warning noise

A USENIX Security 2026 wallet-intervention study tested approval-phishing
mitigations. Spending-cap suggestions increased cap configuration; active
spender warnings and delayed confirmation significantly increased phishing-task
cancellation, while passive warnings were weaker. The active spender warning
had the highest observed cancellation rate in the reported conditions.
<https://usenix.org/conference/usenixsecurity26/presentation/guan>

Implication: use interruptive friction sparingly for high-confidence dangerous
permissions, poisoned destinations, sanctions hits and blind signing. Use
inline disclosure for advisory/incomplete states. Do not interrupt every
transaction.

### 6. Address-poisoning UX must fight prefix/suffix recognition

MetaMask describes address poisoning as attackers planting zero-value or tiny
transfers from vanity addresses that match the start/end of a previously used
address. Its recommended user behavior is to verify the middle characters, not
only the prefix/suffix; MetaMask now uses blocking warnings for close
lookalikes and alerts for first-time recipient addresses.
<https://support.metamask.com/stay-safe/protect-yourself/wallet-and-hardware/address-poisoning-scams/>

Implication: never present shortened addresses as sufficient verification.
Payment-destination and poisoning outputs should distinguish exact matches,
lookalike matches, new recipients, zero-value-only history and missing history,
and should instruct the user to compare the full address including middle
characters.

### 7. Simulation is useful evidence, but never truth

Blockaid markets pre-signing state changes, transaction validation, entity
assessment, address-poisoning protection, OFAC screening, EIP-712/ERC-4337 and
bulk support at sub-300ms P99 latency.
<https://blockaid.io/transaction-security>

GoPlus transaction simulation exposes success/revert state, revert reason,
suspicious URL, logs, native/ERC20/ERC721/ERC1155 balance changes, allowance
changes, risk flags and suspicious addresses.
<https://docs.gopluslabs.io/reference/gettransactionsecurityinfousingpost>
<https://docs.gopluslabs.io/reference/response-detail-copy-2>

However, WalleTruth/WalletProbe shows why simulation cannot be treated as
truth: all tested simulator-supporting wallet extensions were vulnerable to
same-block transaction-dependency attacks in the study, because a preceding
transaction can change the state that the target transaction depends on.
<https://dl.acm.org/doi/full/10.1145/3797150>
<https://arxiv.org/html/2504.11735>

Implication: if Cognivern adds simulation, the interface should say “simulated
against current chain state” and show simulation status/failure separately
from deterministic policy. A successful simulation must not become release
eligibility by itself.

## Assessment of the current Cognivern surfaces

Already aligned:

- outcome-first release stamp: held/stopped/cleared;
- payment authority separated from evidence: “cleared, not paid” and “eligible,
  not executed”;
- fail-closed posture for absent approval or incomplete requirements;
- concise front-of-slip decision, with progressive detail on the back;
- cost accounting, latency, hashes, signer state, artifact JSON and explicit
  boundaries;
- deterministic evidence and policy rather than model-only release authority;
- supplier-assurance runner already asks a person only when the agent needs
  human evidence or authority.

Gaps fixed in this pass:

- the release slip now shows a decision-specific **Next action** rather than
  leaving the user to infer recovery from raw reasons;
- the slip now shows artifact generation time and a point-in-time evidence
  caveat beside the hash;
- public evidence exhibits now carry explicit next actions;
- the payment-risk miner implementation now includes additive `next_action`
  copy tailored to blind signing, standing/unlimited permissions, phishing
  origins, zero-priced orders, unavailable evidence, poisoning matches, exact
  matches and insufficient recipient evidence. The live public miner service was
  redeployed with this additive field on 2027-01-02 without changing the
  registered YAML schemas or hashes.

Remaining gaps:

1. Signing risk does not yet expose normalized balance/allowance/state diffs.
   Add them only behind a labeled simulation evidence source; do not imply
   execution certainty.
2. Signals do not yet have a uniform source/freshness schema. Add structured
   `source`, `observed_at`/`as_of`, `availability` and cache metadata before
   mainnet positioning.
3. Confidence is implicit. We need a documented confidence policy for
   deterministic signals, single-source external flags, multi-source agreement
   and missing evidence.
4. Payment-destination verification is still blocked by Telegraph’s missing
   live response schema. The product design should nevertheless preserve a
   place for recipient/memo/network compatibility evidence.
5. We do not yet measure user success: time-to-correct-action, false rejections,
   overrides, repeated warnings, or downstream loss prevention. Add these to
   pilot instrumentation before scaling UX claims.

## Non-goals

- Do not use an LLM as the core risk oracle.
- Do not present “no flags” as proof of safety.
- Do not warn punitively or blame users.
- Do not create a long remediation checklist when one correct action exists.
- Do not claim compliance clearance, fraud certainty or simulation truth.
