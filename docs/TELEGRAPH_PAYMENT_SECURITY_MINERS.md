# Telegraph payment-security miner portfolio

> Operating plan for the eight commercial payment-security intelligence
> opportunities announced by Telegraph on 1 January 2027. This is a
> post-Season-II commercial positioning workstream, not a Part 2 submission
> catch-up.

Status: **deployed proof of concept; address-poisoning and signing-risk
registrations active and routable** as of 2 January 2027. Exact public intent
catalog entries, miner validation guidance, paid-demand statistics, active
competitor manifests and public evidence-source endpoints have been inspected
through the guarded retrieval boundary. The public payment-risk service is live
under `https://api.cognivern.persidian.com/payment-risk/`; the poisoning miner
was registered as registration id **8026** in Sepolia transaction
`0xa7c229f495011e996ea46926dda9503af9a05fc0a8ccaae5681445ad758b6037`, and the
signing-risk miner was registered as registration id **8031** in Sepolia
transaction `0x11d2f256c3c092cc4aee1b5bbcf83fff6c79f66848abec70e5aec797dae7d060`.
Both registrations are indexed, active and routable. Validation is currently
off network-side (`migration 0051 not applied`), so no answer-quality
validation approval is claimed. No external paid API has been committed to.

## Strategic read

Telegraph is recruiting supply-side intelligence for concrete payment-security
workflows: address risk, token security, stablecoin peg state, source-of-funds
tracing, transaction simulation, signing risk, payment-destination checks, and
address-poisoning detection.

This is materially closer to Cognivern's payment-assurance thesis than most of
the earlier generic intelligence work. It validates the supplier-payment wedge:
transaction caps are not enough; consequential payment execution needs
bounded evidence, policy, provenance, and escalation.

The commercial opportunity is real but easy to overestimate. Telegraph is
explicitly inviting thin wrappers around existing APIs, so undifferentiated
proxy miners will appear quickly. The useful miner is not "call one risk API";
it is a fast, schema-exact composite that reconciles independent evidence,
exposes confidence/lineage, fails closed, and keeps marginal cost predictable.

## Recommended scope

Do **not** register all eight. Build one shared web3 payment-risk evidence
service, then expose a small number of intent-specific miner surfaces.

Initial priority after inspecting the live catalog:

1. **Transaction Signing Risk** — schema-ready and aligned with payment
   assurance. Calldata/typed-data approval analysis can be differentiated if
   we implement deterministic parsing and policy rather than merely forwarding
   a third-party score.
2. **Address Poisoning Detection** — schema-ready and technically tractable,
   but already has several exact-comparison/history competitors. We should only
   continue if the wallet-history and evidence-quality implementation can be
   meaningfully better.
3. **Payment Destination Verification** — best conceptual fit, but the live
   intent currently has **no response format**, zero miners, and
   `onchain.ready=false`. Treat it as a watchlist item rather than something
   that can be registered now.

Defer initially:

- **Transaction Simulation** — schema-ready but operationally heavier because
  of fork/simulation infrastructure, latency, and chain coverage.
- **Blockchain Address Risk** — schema-ready but crowded; only worth doing as
  a composite with independent evidence and confidence, not as a simple proxy.
- **Token Security Verification** — currently no response format and zero
  miners; easy to imagine but likely commoditized when activated.
- **Source of Funds Tracing** — currently no response format and zero miners;
  valuable but data-hungry and higher compliance/liability complexity.
- **Stablecoin Peg Verification** — currently no response format and zero
  miners; likely commoditized market data when activated.

## Architecture direction

```text
shared web3 payment-risk evidence service
  ├─ chain/address normalization and validation
  ├─ recipient-history and lookalike-address analysis
  ├─ calldata/approval/permission decoding
  ├─ external evidence adapters with provenance and cost metadata
  ├─ deterministic risk policy + confidence/lineage objects
  └─ intent-specific Telegraph miner endpoints/YAML surfaces
```

Runtime determination should be deterministic first. LLMs may help build
integrations or explain evidence, but they should not be the core risk oracle.
A missing upstream source must degrade to explicit uncertainty, not a guessed
low-risk answer.

The same service should later be consumable inside Supplier Payment Assurance,
whether the selected evidence provider is our miner or a better third-party
Telegraph miner. Demand-side usefulness does not depend on winning every
supply-side category.


The outcome/output and warning-UX contract is now documented in
[`docs/internals/payment-security-outcome-ux.md`](internals/payment-security-outcome-ux.md).
It is the controlling design reference for adding payment-risk evidence to
Supplier Payment Assurance: sparse high-friction intervention, one constructive
next action, explicit evidence freshness/availability, and no treatment of
simulation as execution truth.

## Live catalog reconnaissance — 2 January 2027

Observed through the guarded retrieval boundary; raw catalog data was not
consumed when the deterministic scan held it. Individual intent endpoints were
subsequently allowed and inspected.

| Intent | Catalog state | Miners observed | Note |
| --- | --- | ---: | --- |
| `TRANSACTION_SIGNING_RISK_GENERAL` | ready, judgment class | 3 | Inputs: `payload`, `chain`, optional `origin`. Output: `recommendation` (`sign/caution/reject`), `risk_level`, `signals`, `summary`. |
| `ADDRESS_POISONING_DETECTION_GENERAL` | ready, hybrid class | 5 | Inputs: `address`, optional `intended_address`, optional `wallet`, `chain`. Scored output: `poisoned`; off-chain `matched_address`, `signals`, `summary`. |
| `BLOCKCHAIN_ADDRESS_RISK_GENERAL` | ready, judgment class | 3 | Inputs: `address`, `chain`. Output: `risk_level`, `risk_score`, `signals`, `summary`. |
| `TRANSACTION_SIMULATION_GENERAL` | ready, hybrid class | 3 | Inputs: `transaction`, `chain`. Scored output: `success`; off-chain revert reason, asset changes, summary. |
| `PAYMENT_DESTINATION_VERIFICATION_GENERAL` | not ready | 0 | `request=null`, `response=null`, no response format, `onchain.ready=false`. |
| `TOKEN_SECURITY_VERIFICATION_GENERAL` | not ready | 0 | Same missing-format state. |
| `STABLECOIN_PEG_VERIFICATION_GENERAL` | not ready | 0 | Same missing-format state. |
| `SOURCE_OF_FUNDS_TRACING_GENERAL` | not ready | 0 | Same missing-format state. |

Competition is already real and is increasing quickly. The current signing-risk
miners describe EIP-712 Permit/Permit2 parsing, marketplace-order inspection,
unlimited-approval detection, raw-hash detection, plain-message screening,
GoPlus spender/target checks, phishing-site checks and, in one newer miner,
OFAC SDN counterparty screening. The poisoning miners describe exact intended-
address comparison, explorer/wallet-history search, dust/zero-value transfer
analysis, multi-chain history in at least one case, shortened-address refusal
and explicit insufficient-evidence behavior.

The catalog's displayed `cost_per_call` `0.00` is rounded. Detailed miner
records inspected for the Truvian miners show `min_price_usdc` `10000` micro-USDC,
i.e. a $0.01 floor per request. Treat all of this as testnet state, not proof of
mainnet pricing.

Implication: an exact-comparison-only or single-source-wrapper proof of concept
is not competitive. Continued supply-side work must either match incumbent
evidence quality and schema discipline or pivot quickly toward consuming these
miners inside Supplier Payment Assurance.

## Demand and validation evidence — 2 January 2027

Paid-demand statistics are weak evidence of organic demand so far. Each ready
new payment-security intent inspected had exactly one paid-delivery row:
`TRANSACTION_SIGNING_RISK_GENERAL`, `ADDRESS_POISONING_DETECTION_GENERAL`,
`BLOCKCHAIN_ADDRESS_RISK_GENERAL`, and `TRANSACTION_SIMULATION_GENERAL` each
showed 1 delivery and 10,000 micro-USDC (about $0.01), all from the same owner
address. The four not-ready intents had no rows. This is consistent with initial
validation or test traffic and should **not** be read as proven commercial
demand. The current miner leaderboard had no entries for the new payment-
security intents.

Validation requirements are now clearer:

- validation is enforced on `devnode.telegraphprotocol.com`;
- after registration, the node asks up to 5 questions per declared intent;
- deterministic/hybrid intents use fixed scoring questions and require the
  scored value to match the reference within tolerance;
- judgment intents use evaluation-pool cases with known good/bad answers where
  available;
- at most 40% of questions may go unanswered, and at least 60% of graded
  questions must pass;
- each answer may take up to 90 seconds, but slow external evidence collection
  still hurts operational quality;
- a YAML file the node cannot build a request from can fail validation;
- epoch disqualification separately removes miners that cannot be reached;
- the refundable bond is $1 test USDC for the first intent, $0.10 for later
  intents, and lower after nine intents, plus gas.

For `ADDRESS_POISONING_DETECTION_GENERAL`, the exposed fixed scoring questions
include the official lookalike fixture and the exact intended-address control.
Our contract tests now cover both shapes locally.

## Candidate data/evidence sources

No source is approved yet; these are candidates whose terms, rate limits,
redistribution rights and marginal costs still need review:

- deterministic local decoding: EVM calldata selectors, ERC-20 approve,
  `setApprovalForAll`, Permit/Permit2-shaped typed data, marketplace/order
  typed data, raw-hash and plain-message patterns;
- chain RPCs: contract bytecode, nonce, simulation/`eth_call`, token metadata
  and current state;
- explorer/history APIs: Routescan/Etherscan-compatible transfer history for
  poisoning and counterparty analysis. A public Routescan endpoint returned
  HTTP 200 and usable token-transfer data in a small probe;
- GoPlus-style security APIs: address security, malicious contract, phishing
  site and token-risk signals. Public GoPlus address-security and phishing-site
  endpoints returned HTTP 200 in small probes;
- public sanctions/exploit/mixer lists: useful as independent evidence but
  requiring careful provenance, freshness and legal framing.

HTTP 200 is not approval to build on these sources. Their terms, rate limits,
redistribution rights, uptime, attribution obligations, testnet suitability and
marginal cost still need review before production registration.

Preliminary constraint inventory, not yet a production-source approval:

- deterministic local parsing has no upstream marginal cost and should remain
  the first evidence layer;
- Routescan's public documentation/search snippets describe keyless
  Etherscan-compatible API access around 2 requests/second and 10,000 calls/day,
  with a free registered tier around 5 requests/second and 100,000 calls/day;
  the documentation pages themselves were held by the guarded scan because of
  API-key/credential examples, so these figures must be verified before relying
  on them;
- GoPlus describes a free tier in public pricing/search material, with usage
  measured in credit units rather than simple request counts; the API worked
  keylessly in small probes but did not expose useful rate-limit headers, so the
  exact keyless allowance and endpoint credit cost remain unknown;
- public chain RPC endpoints are not acceptable as a production evidence layer
  without provider, chain coverage, uptime and cost review;
- OFAC/sanctions evidence is potentially high-value because a competitor uses
  it, but list provenance, update cadence, legal framing and matching precision
  need a separate review before implementation.

For the current testnet proof of concept, upstream volume is small enough that
the local in-memory cache is primarily a latency/control measure. Before any
mainnet-scale deployment, source quota accounting must become persistent and
chain-aware.

## First proof of concept — implemented locally

`packages/payment-risk-miner/` is a zero-dependency Node proof of concept for
the two schema-ready priority intents. It is deployed as an isolated service so
the main backend and Dubai judge surfaces are not coupled to this experiment.
It is not yet proven competitive with the best existing miners.

Implemented:

- `GET` and `POST /signing-risk` — deterministic signing-risk assessment for
  raw hashes, raw hex, JSON transactions, EIP-712-style typed data, direct
  object payloads and plain messages;
- approval calldata decoding for ERC-20 `approve`, allowance increase/decrease,
  `setApprovalForAll`, `permit`, `transfer` and `transferFrom`;
- critical/reject handling for blind 32-byte hash signing, approval-for-all
  grants, unlimited or very large allowances and plaintext secret-material
  requests;
- caution rather than blanket rejection for bounded approvals and unknown
  calldata;
- typed-data extraction for permit-like messages, nested Permit2-style
  allowances and zero-priced marketplace-order components;
- extraction of involved spenders, operators, recipients and verifying
  contracts, followed by GoPlus address-security and phishing-site checks with
  explicit unavailable-source signals;
- `GET` and `POST /address-poisoning` — exact intended-address comparison,
  display-prefix/suffix lookalike detection, invalid-address fail-closed
  behavior, insufficient-evidence output when no comparator exists, and
  Routescan/Etherscan-compatible wallet-history analysis for zero-value
  lookalike counterparties;
- server-side required-parameter validation with HTTP 400 for missing contract
  inputs;
- `GET /health`;
- Telegraph-compatible response envelopes including exact processed/scored
  fields plus `brief`, `answer` and `as_of` metadata;
- additive `next_action` guidance in runtime responses, tailored to blind
  signing, standing/unlimited permissions, phishing origins, zero-priced orders,
  unavailable evidence, poisoning matches, exact matches and insufficient
  recipient evidence. The live service was redeployed with this additive field
  on 2027-01-02; public smoke returned it for both the blind signing hash and
  exact-address poisoning controls;
- `next_action` is intentionally additive runtime output only: it is not
  declared in the registered YAML schemas yet, so the registered YAML hashes
  remain unchanged. Declare it in the schema only when a validation-enabled
  registration update is actually worthwhile;
- in-memory positive/negative caching and in-flight request sharing for public
  GoPlus and Routescan evidence, with cache counters exposed by `/health`;
- separate draft manifests at
  `packages/payment-risk-miner/telegraph/cognivern-signing-risk.yaml` and
  `packages/payment-risk-miner/telegraph/cognivern-address-poisoning.yaml`,
  following the incumbent pattern of independent registrations per intent;
- 31 passing `node:test` tests, including the official-style poisoning
  lookalike fixture, exact-address control, processed signing fields, health,
  manifest serving, missing-input behavior, evidence-cache behavior and
  public-endpoint rate limiting.

Known proof-of-concept limitations:

- no dashboard pre-registration validation run: the documented validation API
  is currently non-functional (`POST /dashboard/validate` answers 405), and the
  dashboard validation UI required sign-in. Instead the live public endpoints,
  exact validation fixtures, YAML bytes/hashes, canonical intents and contract
  call were checked directly, and `registerMiner` was dry-run successfully
  before submission;
- no measured p50/p95 latency or upstream failure rate under realistic load;
- no persistent upstream quota accounting or cost/latency telemetry beyond
  process-local cache counters;
- no chain RPC lookup, contract/EOA determination, simulation or token
  metadata;
- no OFAC/sanctions-list adapter, even though at least one competitor advertises
  OFAC SDN screening;
- GoPlus/Routescan coverage, rate limits and terms are unreviewed;
- external public evidence is limited to supported EVM mainnets; unsupported
  or test chains degrade to explicit insufficient-evidence signals;
- no answer-quality validation result, ranking result, rollback drill or live
  demand evidence yet for registration 8026; validation is currently off
  network-side.

## Small fixed-corpus benchmark — 2 January 2027

A small direct GET benchmark compared the local proof of concept with Truvian,
False Green and Praman for signing risk, plus Truvian, False Green, Praman,
Osuwon and Plumbline for address poisoning. Responses were saved and passed
through the guarded scan boundary before scalar comparison. This was not a
validator emulation and each latency number is a single sample, so it is useful
for directional evidence only.

| Case | Local result | Incumbent result pattern | Directional read |
| --- | --- | --- | --- |
| Official poisoning lookalike | `poisoned=true`, 5 ms | all tested incumbents also true; 68–408 ms | exact-comparison correctness is table stakes; local deterministic path is fast |
| Exact intended-address control | `poisoned=false`, 6 ms | all tested incumbents also false; 103–428 ms | local passes the exposed control |
| Blind 32-byte hash | reject / CRITICAL, 116 ms | Truvian and False Green reject/CRITICAL; Praman sign/LOW | local matches the safer answers and exposes a competitor false-negative |
| Unlimited ERC-20 approval | reject / CRITICAL, 639 ms | False Green reject/CRITICAL; Praman reject/HIGH; Truvian caution/HIGH | local is strict and competitive, with latency dominated by GoPlus lookups |
| Large Permit2-style allowance | reject / CRITICAL, 649 ms | False Green reject/CRITICAL but 5.1 s; Truvian caution/HIGH; Praman sign/LOW | nested typed-data handling is a real differentiator in this corpus |
| Zero-priced marketplace order | reject / CRITICAL, 273 ms | Truvian reject/CRITICAL; False Green caution/MEDIUM; Praman sign/LOW | local matches the strongest incumbent answer |
| Seed/private-key request | reject / CRITICAL, 1 ms | Truvian and False Green reject/CRITICAL; Praman sign/LOW | straightforward deterministic win when no external lookup is needed |
| Ordinary sign-in text | sign / LOW, 220 ms | Truvian and Praman sign/LOW; False Green caution/MEDIUM | local avoids over-warning on a clearly non-transactional sign-in message |

The benchmark makes the local proof of concept credible enough to continue
toward a deployment dry run. It does **not** prove validator success, ranking
success, or commercial demand. The main remaining quality gaps are upstream
persistent quota telemetry, sanctions-list evidence, contract/EOA context,
broader chain coverage, and repeated latency measurements rather than single
samples. A cache smoke test reduced a repeated unlimited-approval signing
lookup from about 932 ms to about 2 ms in one local sample by reusing GoPlus
address evidence.


## Deployment and registration state — 2 January 2027

Public endpoints verified after deployment. A pre-validation deployment fix
also corrected the small per-caller rate limiter so proxied callers are keyed by
`X-Forwarded-For` rather than all sharing the nginx loopback peer; the internal
allowance is 5 requests/second while the YAML conservatively declares 2/second.
The YAML bytes and registration hash were unchanged:

- `GET /payment-risk/health` returns the service manifest list and evidence-
  cache counters;
- `GET /payment-risk/cognivern-address-poisoning.yaml` serves SHA-256
  `5ade9d299a2f5c1898aad6b49f2bae99616b4ab37aea3abcac00b5ab49e49a49`;
- `GET /payment-risk/cognivern-signing-risk.yaml` serves SHA-256
  `563028579a528fdd969b1ab4da5d3963e0268a28ddfdc99c9fe068f8327ef594`;
- the official-style poisoning lookalike returns `poisoned=true` publicly;
- the exact intended-address control returns `poisoned=false` in local contract
  tests;
- a bare 32-byte signing hash returns `recommendation=reject` and
  `risk_level=CRITICAL` publicly.

Registration preflight and submission:

1. Both intent strings were confirmed canonical on the active Ethereum Sepolia
   diamond.
2. `registerMiner` for each manifest succeeded as an `eth_call` dry run from the
   existing Cognivern Telegraph agent wallet.
3. A local fork simulation showed the poisoning registration would move exactly
   100,000 micro-USDC (0.10 test USDC) from the agent wallet, plus testnet gas.
4. The first real registration transaction,
   `0x0d78a2f72dd6a5d200e4b39eed4aef7f61e9cc9dc4570c5102da7d5d00fb792c`,
   failed because the manually chosen 800,000 gas limit was too low. It mined
   with status 0 and did not register the miner. Operational lesson: use
   `cast estimate` rather than copying the older 800,000-update-gas example;
   the same call estimated about 1.81 million gas.
5. The corrected transaction succeeded:
   `0xa7c229f495011e996ea46926dda9503af9a05fc0a8ccaae5681445ad758b6037`,
   emitting registration id **8026** for slug `cognivern-address-poisoning` and
   transferring 0.10 test USDC as expected.

Node outcome after indexing: registration 8026 is `active`; the slug, YAML URL,
hash, fee address, price and `ADDRESS_POISONING_DETECTION_GENERAL` intent all
match the deployment. Validation did not run because the node currently reports
`mode: "off"` / `migration 0051 not applied`, the same network-side limitation
previously observed for miner 6898. The intent state is therefore `not_queued`
and `routable: true`; no separate validation approval is claimed. The node
successfully fetched the public YAML at 05:41:11Z, which verifies the public
route, hash and schema load path but not answer quality. The miner-status
endpoint later reported `online` for `ADDRESS_POISONING_DETECTION_GENERAL` at
2027-01-02T10:00:23Z; no leaderboard entry or actual request demand had
appeared by the following hour.

Continue to monitor:

```bash
curl -sS https://devnode.telegraphprotocol.com/api/miners/8026
curl -sS https://devnode.telegraphprotocol.com/api/miners/8026/validation
curl -sS 'https://devnode.telegraphprotocol.com/miner-status?miner=cognivern-address-poisoning'
```

Because validation is off network-side, the poisoning canary cannot provide the
planned quality gate. It still proves the registration/indexing pipeline. Any
signing-risk registration should therefore be a separate explicit decision: it
will go live without answer-quality validation too.


Signing-risk registration followed only after separate operator approval,
because validation remains disabled network-side. Preflight repeated the
canonical-intent check, live YAML hash check and static `registerMiner` call;
the transaction then succeeded on the first attempt with a 2.1m gas limit:
`0x11d2f256c3c092cc4aee1b5bbcf83fff6c79f66848abec70e5aec797dae7d060`, emitting
registration id **8031** for slug `cognivern-signing-risk` and transferring
0.10 test USDC.

Node outcome after indexing: registration 8031 became `active` at
2027-01-02T10:54:31Z. The slug, YAML URL, hash, fee address, price and
`TRANSACTION_SIGNING_RISK_GENERAL` intent all match the deployment, and the
node fetched the public signing YAML successfully at 10:54:30Z. Validation did
not run because the node reports the same network-side `mode: "off"` /
`migration 0051 not applied` state; the intent is `not_queued` and
`routable: true`. No separate validation approval is claimed. `miner-status`
was still empty shortly after indexing, so epoch/status reachability remains a
monitoring item rather than a proven outcome for this second miner.

Continue to monitor:

```bash
curl -sS https://devnode.telegraphprotocol.com/api/miners/8031
curl -sS https://devnode.telegraphprotocol.com/api/miners/8031/validation
curl -sS 'https://devnode.telegraphprotocol.com/miner-status?miner=cognivern-signing-risk'
```

## Reconnaissance checklist before registration

Complete these before registering any new intent:

- exact intent slugs, input/output schemas, validation examples, scoring
  criteria, latency expectations, and price/cost constraints;
- existing miner inventory per intent, including apparent quality, price,
  request counts, and whether validators are already active;
- evidence of real demand versus supply-side recruitment only;
- external API/data-source terms, rate limits, redistribution rights, uptime,
  and marginal cost per call;
- minimum chain coverage needed for a credible first version;
- whether response schemas permit provenance, confidence, reasons, and
  evidence timestamps rather than only a scalar risk score.

## Implementation gates

A miner is ready for testnet registration only when it has:

1. schema-exact local fixtures, including malformed-input and missing-evidence
   cases;
2. deterministic unit tests for the core risk logic;
3. measured latency and marginal upstream cost per answer;
4. explicit uncertainty/fail-closed behavior;
5. a deployed health endpoint and YAML manifest;
6. a rollback/kill-switch plan;
7. no claim of legal compliance, fraud certainty, or sanctions clearance.

## Next milestone

Both canary registrations are now active and routable. Because validation is
off network-side, the next decision should be based on epoch reachability,
direct endpoint quality and any actual demand rather than a validation score:

1. watch registrations 8026 and 8031 for epoch status, ranking and real
   requests;
2. expand the benchmark with repeated samples, malformed inputs, wallet-history
   cases, Permit/Permit2 variants and uncertain cases;
3. measure realistic p50/p95 latency and upstream-failure behavior rather than
   relying on the initial single-sample comparison;
4. add persistent quota telemetry, chain RPC/contract context and reviewed
   sanctions evidence only if validator feedback or demand justifies the work.

Treat both registrations as low-cost market-learning experiments, not as
evidence of demand. Keep **Payment Destination Verification** as a watchlist
item until Telegraph publishes a response format. A parallel demand-side
integration inside Supplier Payment Assurance may be more valuable than
operating a commoditized supply-side miner.

Current recommendation: continue only as a contained testnet experiment, not as
a revenue assumption. Do not add more intents merely because registration is
cheap, do not bundle multiple intents into one registration while every
declared intent must pass for registration to succeed, and do not buy premium
evidence sources before validator feedback or real demand exists.

## Operational constraints

- Keep existing Dubai Championship judge access and supplier-assurance surfaces
  available; do not destabilize them for this work.
- Use testnet funds only until Telegraph mainnet economics and demand are
  better understood.
- Do not buy premium data/API access merely to experiment. First establish
  evaluator requirements, demand, and whether free/public sources are
  contractually usable.
- Do not represent risk output as compliance truth. It is evidence for a
  decision, with provenance and limitations.
