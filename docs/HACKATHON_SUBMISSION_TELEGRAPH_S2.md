# Telegraph Protocol Season II — Cognivern Submission (working doc)

> Working submission document. Durable rails: [`./TELEGRAPH.md`](./TELEGRAPH.md)
> (governed calls, compliance-on-payment, ledger) and
> [`./SPONSORED_CREDITS.md`](./SPONSORED_CREDITS.md) (sponsored inference,
> verified-answer economics). Pre-submission pass:
> [`./SUBMISSION_CHECKLIST.md`](./SUBMISSION_CHECKLIST.md).

**Track:** Apps & Agents · **Missions:** 02 (stablecoin agent expense ledger +
compliance proof on payment) and 10 (model economy / cost per verified answer)

## TL;DR

Cognivern is the economic control plane for agentic work. On Telegraph it
turns raw miner calls into governed, payable, verifiable settlements: every
paid call is a CRE run with a signed `telegraph.signal` artifact; a
compliance screen can gate the payment itself; each compliant call can carry
a signed evidence bundle and spend-guard evaluation; low-confidence signals
pause in a human approval inbox; and sampled inference answers are judged by
paid evaluator miners into a cost-per-verified-answer leaderboard.

## Final deadline-extension status — December 4, 2026

The official Season II submission form is **now live** at
`https://anjoman.ai/dashboard/submit`. Per the December 4 Co-Founder
announcement, **development is allowed to continue throughout the submission
period**: all eligible contributions completed before **Tuesday, December 8,
2026, at 08:00 UTC** will be considered for judging across all three tracks,
missions, commercial use cases, and integrations. The early Anjoman
submission/listing (`57548219-d7dd-4e58-a2f4-48dc89013485`) and public posts do
not replace completing the official submission form before the deadline.

A machine-readable final evidence index is now published at
[`../src/frontend/public/evidence/telegraph-s2-final-manifest.json`](../src/frontend/public/evidence/telegraph-s2-final-manifest.json)
(served as `/evidence/telegraph-s2-final-manifest.json`), SHA-256
`568cd6ea6acd5974a07f79ac540effe01bef25a1d431eadb786662824137a752`. It maps the
commercial use-case coverage, public evidence artifacts, trust boundaries, and
explicit non-claims for judges.

Judges or reviewers can reproduce the local integrity check without purchasing
anything:

```bash
pnpm telegraph:evidence:verify
```

Expected result: `verified: true`, the pinned manifest hash above, and
`verifiedArtifactCount` equal to `artifactCount` (currently 9/9). The verifier
recomputes every indexed artifact hash and checks that blocked/unbuilt sponsor
areas remain explicit non-claims.

Public accessibility was checked on December 3 at approximately 22:50 UTC:
`https://cognivern.persidian.com/supplier-assurance`, `/telegraph`,
`/evidence/telegraph-s2-final-manifest.json`, the fresh Siemens chain artifact,
and the approved Monad assurance artifact all returned HTTP 200. The three
fetched evidence hashes matched the pinned SHA-256 values exactly. Keep these
routes and artifacts accessible through judging. The `/telegraph` page also rendered the `Season II manifest` link in the served HTML. After the 23:49 UTC manifest revision, a cache-busted public recheck at approximately 23:54 UTC returned HTTP 200 and exact hash matches for the final manifest, Gemini retry supplement, fresh Siemens chain, and approved Monad assurance artifact; `/supplier-assurance` rendered the retry-supplement link.

### Commercial strengthening completed inside the extension window

- **Supplier Payment Assurance packaging:** `/supplier-assurance` is now a
  buyer-readable evidence dossier linking the fresh Siemens chain, Monad paid
  assurance approved path, fail-closed control, open-model matrix, artifact
  hashes, and explicit proof/non-proof boundaries. The durable brief is
  [`./TELEGRAPH_SUPPLIER_ASSURANCE_BRIEF.md`](./TELEGRAPH_SUPPLIER_ASSURANCE_BRIEF.md).
- **Fresh Siemens evidence chain:** two fresh specialist purchases (`$0.0400`
  total testnet specialist spend, zero model cost) produced structurally
  sufficient registry and vendor evidence. Public artifact:
  `siemens-fresh-evidence-chain-20261203.json`, SHA-256
  `38c84b03d337ba4ed05ba2d53af03b16bdb852ce4812183eb0c26db81eaead6a`. This is
  `evidence_complete_not_payment_authorized`, not a supplier payment.
- **Monad x402 paid assurance:** distinct payer/payee testnet settlement now
  gates a richer deterministic assurance artifact. The approved high-value
  path returned `proceed / eligible_not_executed`; the missing-approval control
  failed closed. Artifacts and transactions are indexed in the final manifest.
- **Evidence diagnostics and miner rotation:** new evidence collection uses
  active miner lineage (`5298`, `4860`, `4471`, `4474`) while preserving the immutable
  legacy lineage as a separate approved historical profile. Optional registry
  cross-check capability boundaries are no longer confused with upstream source
  outages.
- **Open-model collector hardening:** transient provider/network failures now
  support opt-in bounded retries and publish safe attempt/error-kind metadata.
  The default remains one attempt so ambiguous paid model calls are not
  duplicated silently.
- **Evidence-authenticity verification:** `verify_evidence_authenticity` now
  distinguishes caller-supplied shape, unsigned hash-linked evidence, signed
  evidence with an untrusted signer, and trusted signed CRE artifacts. The
  current Siemens CRE artifacts verify as `unsigned_hash_linked_evidence` —
  not trusted-signer evidence.
- **Open-model commercial intelligence:** the four-case supplier-diligence
  matrix now covers Qwen (`qwen4-max`) and Groq with 5/5 evidence hashes, two
  completed parent purchases, and 10/10 observed model calls priced. Groq reached
  all four expected governed decisions; Qwen reached three and failed closed on
  the positive-control governed leg as unparseable. This is Alibaba/Qwen
  commercial-intelligence evidence only in the sense that Qwen was exercised through the open
  OpenAI-compatible provider path; it is not an Alibaba adoption or partnership
  claim.

### Sponsor/use-case claim discipline for the final form

| Area | Final claim status |
| --- | --- |
| Solana commercial applications / agentic payments | Covered as devnet rehearsal evidence: governed intelligence → authorization → auditable settlement, replay control, held control. No mainnet or production payment claim. |
| Alibaba Cloud / Qwen commercial intelligence | Covered as model-agnostic supplier-diligence evidence using Qwen plus comparison models. No adoption/partnership claim. |
| Monad x402 agentic payments | Covered as testnet paid evidence release with approved and fail-closed controls. Not supplier-payment execution. |
| Tencent / Hunyuan | Blocked, not claimed. `hy4-flash` free quota exists but the service remains stopped; support ticket `202612038694` is open. |
| Virtuals ACP | Not claimed. A real claim requires registered agent, signer/wallet credentials, builder code, and job-lifecycle integration. |
| Statseeker, ByteDance, P2P.org, NVIDIA, Ethereum, Animoca | Not claimed for this submission; no concrete integration or evidence artifact is asserted merely because a sponsor brief exists. |

## Live evidence (all re-runnable)

| Claim                                    | Evidence                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compliance proof attached to payment     | `POST /api/telegraph/compliant-call` — sanctions screen `clear` (screening run `9961cba1-130a-43cd-8968-7088e4fa1a16`, Sanctions Name Evidence `710637`) → parent `GAS_PRICE` settled (run `3dd5beff-f9ad-4d89-9648-53d3804c36c2`, TxLens `9002`, `telegraph.signal` artifact `5ea178aa-185e-4e39-a611-a8f22396cbb8` carrying `compliance.verdict: "clear"`)                 |
| Compliance gate blocks downstream paid spend | `compliant-call` screening `ISIL KHORASAN` via **Counterproof Sanctions Screener** (miner `731002`) → verdict `hit` (`matched=true`) → parent `GAS_PRICE` purchase **denied before settlement**. Screening run `e916cddf-2032-4e8f-bfce-e9be80f83a0c`; gate-decision run `2f509267-f0c2-466d-9b70-5ca37f658221`; only the $0.01 screen was paid                              |
| Inconclusive screen blocks downstream paid spend | `compliant-call` with a paid but uninterpretable screen response → verdict `unknown` (`no recognizable verdict field in screening response`) → parent purchase **denied before settlement**. Screening run `9e349959-82a8-4d89-9980-4794000c55d4`; gate-decision run `f4300716-fa82-4f1f-9073-fbb70a40a3bf`; only the $0.01 screen was paid                                  |
| Shareable payment evidence               | New `compliant-call` attempts attach a signed `evidenceBundle` before artifact persistence and expose it through `GET /api/telegraph/evidence/:runId`; authenticated retrieval verified on blocked gate run `f7d012d6-ae46-4f9e-8c14-6cbc60fdf908`, evidence hash `7058b798e116579a9ddf1790f777228102f2c1bd113be4787204d83f511bf41e`                     |
| Expense ledger with reverse states       | `GET /api/telegraph/ledger` — 137 calls, 102 paid calls, $1.00 cumulative recorded spend; dispositions include `approved / held_pending / released / quarantined / blocked / failed`; records now surface evidence hash/path, verdict source, and policy violations when present                                                                                               |
| Human-in-the-loop                        | `/inbox` — held telegraph runs approve (release) or reject (quarantine); UI-verified approve on run `55c4484a`                                                                                                                                                                                                                                                               |
| Verified-answer economics                | `POST /api/credit-programs/:id/verify-sample` — Groq `openai/gpt-oss-120b` program `prog_3c75599c-3913-4fcc-8edd-2aedc5674f08`; leaderboard: 20 ok calls, 19 sampled, 6 correct / 1 incorrect / 12 unknown, `verifiedAccuracy 0.857`, `costPerVerifiedCorrectUsd ≈ $0.0065`                                                                                                  |
| Cross-miner agreement                    | `verify-sample {"agreement":true}` — two distinct evaluators (TxLens + AssistWire) per record; verdicts persist only on unanimous decided verdicts, else `unknown` with per-evaluator breakdown. Live result: 3 unanimous `correct`, 7 `no consensus` — mostly TxLens held/unparseable, plus one genuine evaluator disagreement (TxLens `incorrect` vs AssistWire `correct`) |
| Independent benchmark                    | `tooling/scripts/agents/telegraph-benchmark.ts` — paid production fixture run: 3/3 pass, `$0.03` measured spend, two paid calls, 5,083ms average latency, 100% hit precision/recall, no review/unknown responses; all three gate runs expose authenticated evidence bundles |
| Anjoman delegated screening → award gate | `POST /api/vendor/sealed-bid/rounds/:id/screen-bidders` — one governed Anjoman task per bidder → `sealed_bid.vendor_screened` events on the round's hash-signed timeline → `/reveal` with `requireScreened` refuses to award an unscreened or hit vendor (403 + verdict map). Code + 27 tests landed; production API key configured/reachable; governed smoke tasks reached Anjoman and held fail-safe, while two $0.50-capped paid tasks hit provider 504s ($0.03 provider-reported unbilled) — paid specialist delegation still unproven |
| Judge re-runnability                     | `tooling/scripts/agents/telegraph-demo.ts` — dependency-free CLI over the live API (`ledger`, `evidence`, `compliant-call`, `anjoman-task`, `verify-sample`, `report`, `screen-round`, `reveal`)                                                                                                                                                                             |
| Demo video | Final public cinematic master: <https://www.youtube.com/watch?v=uYV_2tRs4Z8> (1:49, 1080p). It presents the Season II “moment before money moves” narrative with cinematic industry plates, disclosed synthetic narration/presenter material, and real supplier-diligence, model-economy, and evaluator footage. |
| Anjoman submission | Official final Season II submission sent as `Cognivern` / Track 3 Apps on 2026-12-06; repository, reviewer, demo, live links, missions, and long-form fields were read back in the edit view. Early listing id `57548219-d7dd-4e58-a2f4-48dc89013485` remains historical and does not replace the final submission |
| Public Apps listing | Updated after submission with the final evidence narrative; saved successfully and currently `In review`, so it is temporarily off the public Apps page pending re-review |

After the first official submission was accepted, the optional links field was expanded on 2026-12-06 and saved/read back with 22 public URLs. In addition to the film, X distribution posts, reviewer surfaces, evidence artifacts, documentation, and repository, it now cites dated public H2 build updates: the November 23 paid benchmark/evidence update (`c0552089`), the November 25 Solana settlement pull request (#106), the December 3 final evidence packet (`e521f094`), the December 4 evaluator API (`acc93de5`), circuit breaker (`b0c11b50`), and ERC-8004 bridge (`e7ab5e36`), and the December 5 clean open-model supplier matrix (`e319c38d`).

The same strengthening pass published a DEV technical breakdown, [Evidence is not permission: making an agent prove a supplier payment](https://dev.to/papajams/evidence-is-not-permission-making-an-agent-prove-a-supplier-payment-1dmk), marked `Fully Autonomous` in DEV's AI-disclosure flow and explicitly disclosing the prize-backed hackathon incentive. The public YouTube description was also updated with the same hackathon disclosure, Telegraph/rules/bounties links, no-spend verification steps, and explicit testnet/devnet limits. A six-post technical thread was then published from `@persidiandotcom`, beginning at <https://x.com/persidiandotcom/status/2129398736162013675>; it discloses the prize incentive, links the film and proof surface, states the final matrix and fail-closed caveat, gives the no-spend reproduction command, states testnet/devnet limits, and points developers to Telegraph plus the technical article. A follow-up reproducibility update at <https://x.com/persidiandotcom/status/2129581952583790935> documents the post-submission integrity catch in commit `e536f9e4`: the verifier exposed a stale pinned manifest hash after the final matrix update, the manifest metadata and public brief were corrected, and `pnpm telegraph:evidence:verify` now returns `verified true` with 9/9 indexed artifact hashes verified. A December 7 visual assurance-gate update at <https://x.com/persidiandotcom/status/2129740136095351163> adds a four-frame motion-design carousel distilled from the cinematic system: evidence is not permission, evidence/policy/approval form the assurance layer, proceed/hold/reject is explicit, and the reproduction endcard states `verified true`, 9/9 artifacts, zero failures, and the no-spend verifier command. The separate public Apps listing was corrected and resent for review: it now uses the final cinematic video, active miner lineage, Qwen/Groq matrix, correct supplier-assurance live link, and explicit testnet/devnet boundaries rather than the earlier Gemini-era narrative. These links are intended to make the growth, education, and reproducibility evidence explicit without relying on a single launch post.

Workspace auth: a workspace JWT (`Authorization: Bearer`) or workspace API key
(`x-api-key`). API base: `https://api.cognivern.persidian.com` · UI:
`https://cognivern.persidian.com/telegraph`.

**Post-deploy verification, November 23.** The production backend was redeployed
from `main` commit `5b9cdc24`, then again from `32e7c831` to activate the
provider-review / disputed-hit approval path. `/health` and `/health/ready` are
green; the active release registers `GET /api/telegraph/evidence/:runId` behind
workspace auth and contains the review pending actions. The November 22 run ids
above still predate bundles, so they will not populate the new endpoint. To
produce a fresh evidence bundle without buying another screen, run this
zero-cost spend-guard denial with a valid workspace credential:

```bash
pnpm exec tsx tooling/scripts/agents/telegraph-demo.ts compliant-call '{
  "minerId": "9002",
  "intent": "GAS_PRICE",
  "params": {"chain": "base", "unit": "gwei"},
  "compliance": {"params": {"name": "COGNIVERN_EVIDENCE_PROBE"}},
  "spendGuard": {"subjectDenylist": ["COGNIVERN_EVIDENCE_PROBE"]},
  "description": "Zero-cost spend-guard evidence probe"
}'
```

Expected: `blocked: true`, `status: "denied"`, a `runId`, and an embedded
`evidenceBundle`; no screening or parent call is purchased. Then run
`pnpm exec tsx tooling/scripts/agents/telegraph-demo.ts evidence <runId>` and
expect the same bundle under `data.evidenceBundle`. Captured on November 23:
blocked gate run `f7d012d6-ae46-4f9e-8c14-6cbc60fdf908`, authenticated
retrieval returned schema `cognivern.telegraph.compliant-call-evidence.v1` and
evidence hash `7058b798e116579a9ddf1790f777228102f2c1bd113be4787204d83f511bf41e`.

**Paid benchmark validation, November 23.** `telegraph-benchmark.ts` ran all
three fixed cases against production: 3/3 passed, `$0.03` measured spend, two
paid calls, 5,083ms average latency, no review/unknown responses, and 100% hit
precision/recall. Run ids: `b70bd57c-c926-4423-ac72-a6a853b1f394` +
`978b4a1a-c457-4bd1-aa60-a0b6cd31be40` (hit denied), `65fa277b-a746-4c93-88f0-3b66c85abf15` +
`e7c8fae6-5263-408d-92d9-2b9aa34fdcc7` (clear approved), and
`8735b278-b099-4fb1-bb8d-043a2f6180d0` (zero-cost spend-guard denial). The
three gate evidence hashes were `d2150c41eae5ae2c2a140b0ff85edec78fc0b558be76c3d67809d579486d73cf`,
`21ea2b050a72bcb39c85dd47037998fbd66c5e79a8f44d3b49f8b20c85e8a7e3`, and
`860fbf813a9e863af935ec43a9277958bbcdff9aaaa8ccfd1425300f13fc0fe9`.

**Live validation, November 22.** The capped Mission 02 sequence spent exactly
$0.10 of Base Sepolia USDC across the canonical clear/hit/unknown cases and
additional exploratory probes. Canonical receipts: clear screening run
`9961cba1-130a-43cd-8968-7088e4fa1a16` + settled parent
`3dd5beff-f9ad-4d89-9648-53d3804c36c2`; hit screening run
`e916cddf-2032-4e8f-bfce-e9be80f83a0c` + denied gate run
`2f509267-f0c2-466d-9b70-5ca37f658221`; unknown screening run
`9e349959-82a8-4d89-9980-4794000c55d4` + denied gate run
`f4300716-fa82-4f1f-9073-fbb70a40a3bf`. Exploratory name probes returned
additional `clear` and `hit` receipts; the `unknown` receipt used a paid screen
whose response deliberately lacked a recognizable compliance verdict.

**Staging evidence, November 21 (not a live Anjoman call).** An agent-governed round on a disposable Canton participant received three bids. The backend rejected an early close (403), accepted close after the deadline (200), then rejected reveal with `requireScreened: true` because no bidder had screening evidence (403). `/verify` still showed a closed round with no winner or result reference. Cancellation succeeded and `/verify` returned a cancellation ledger reference, still with no winner. This proves the opt-in refusal and cancellation paths over HTTP. It does not prove that Anjoman returned a verdict or that an award without `requireScreened` is screened.

## What changed this season (git-visible)

- `feat(inference): openai-compatible backend for sponsored-credit programs` — provider-agnostic upstream (Groq live)
- `feat(verification): cross-miner agreement mode for verify-sample` + flaky-evaluator demotion
- `feat(telegraph): judge-facing CLI for re-running live evidence`
- `feat(telegraph): cumulative spend trajectory on intelligence ledger`
- Provider-aware compliance verdicts (`clear / hit / review / unknown`), including Counterproof `CLEAR / REVIEW / BLOCK` labels and explicit-provider precedence over recursive guesses
- Signed `evidenceBundle` on every compliant-call gate/settlement artifact + authenticated `GET /api/telegraph/evidence/:runId` + `telegraph-demo.ts evidence <runId>`
- Fail-closed `spendGuard` on `compliant-call` (screening/total caps, miner and intent allowlists, hashed subject terms, consensus count, budget linkage) with violations recorded before and after screening
- Human-review path for provider `review` and explicitly disputed `hit` compliance gates via the existing CRE approval inbox (`held_pending → released/quarantined`)
- Independent fixed-case benchmark harness (`telegraph-benchmark.ts`) with declared ground truth, optional OpenAI-compatible baselines, JSON/Markdown reports, cost/latency, review/unknown/error rates, and false-positive/false-negative metrics
- `test(inference): cover openai-compat backend contract` (7 tests)
- Anjoman API-key rail — `AnjomanService` (`/agent/chat`, async-job poll/cancel, escrow balance) + `governedAnjomanTask` (`telegraph.signal`, `paymentMethod: "anjoman_api_key"`, fail-safe held)
- Anjoman-delegated vendor screening for sealed-bid rounds — `sealed_bid.vendor_screened` governance events + `requireScreened` reveal gate + UI badges + judge CLI
- `feat(telegraph): governed Solana settlement rail` — `SolanaSettlementService` (mandate-guarded SPL USDC `transferChecked`, idempotent `intentId`), `compliant-call` settlement leg with pre-screen guards, `settlementTransfer` evidence, x402 `ExactSvmScheme` registration, diligence-eval `--settlement-payee` + `/verify` settlement node (PR #106)
- Ledger/compliance/CRE rails from earlier commits (`18ccb457`, `47988448`, …)

Latest verification for the assurance slice: focused Telegraph compliance,
evidence, recorder, ledger, and benchmark unit tests pass; backend and frontend
typechecks pass; API client/sealed-bid UI lint passes; `git diff --check` is
clean; authenticated production evidence retrieval succeeded on run
`f7d012d6-ae46-4f9e-8c14-6cbc60fdf908`; and the paid benchmark passed all
three production fixture cases with `$0.03` measured spend.

## Honesty bounds (say these out loud)

- Payments are x402 stablecoin on a testnet rail — label as such.
- Verdicts are paid evaluator-miner assertions linked to governed runs, not
  independent ground truth. Agreement mode raises the bar (two miners must
  concur) but remains correlated miner opinion with receipts.
- `unknown` verdicts are stored and excluded from accuracy — never counted correct.
- Provider `review` is distinct from malformed `unknown` and now creates an
  approval-inbox case when the screening call itself was approved; `hit`
  requires explicit `compliance.disputeHit`, while `unknown` and undisputed
  hits still block payment.
- The benchmark harness declares independent fixture ground truth and reports
  response hashes/metrics. `--dry-run` validates the suite; the November 23
  paid production fixture run passed 3/3 cases with `$0.03` measured spend.
  Three cases are evidence, not broad coverage.
- Shareable bundles omit the screened subject and sit behind workspace auth;
  they carry hashes and run linkage, not a public unauthenticated receipt.
- `spendGuard` proves the evaluated request stayed inside the declared caps
  and allowlists. `budgetId` is linkage only; it does not yet debit a budget.
- Anjoman is configured and reachable on production. Governed smoke tasks
  created fail-safe held runs; two paid attempts hit provider-side 504s and
  the balance endpoint reported `$0.03` cumulative unbilled, so do not claim
  completed paid specialist delegation yet.
- Only `open`-disclosure-tier records are sampled; private/detailed content is never sent to evaluators.
- Solana settlement evidence is a single exact `0.01` USDC devnet rehearsal.
  It proves the authorization, recovery, and replay-control loop on-chain,
  but it is not mainnet evidence, not production readiness, and not a
  commercial supplier payment. The original single-use claim is consumed;
  any future rehearsal requires a new mandate, envelope, funding decision,
  and explicit approval.
- No custom on-chain program is deployed; the reviewable surface is the
  TypeScript service, not contract code.

## Terminal proof position and submission state (Nov 29)

**Terminal position.** The supplier-payment evidence chain is complete for
hackathon purposes: the final policy-complete report made all three governed
models proceed, offline Gate 1 marked the exact report
`eligible_for_rehearsal`, an isolated worker executed exactly `0.01` devnet
USDC once, same-envelope reconcile recovered the confirmed receipt, replay
returned the original signature without a second payer transaction, the held
control transferred nothing, and the worker VM was destroyed after evidence
preservation. This is strong evidence for the control loop; it remains
devnet/testnet evidence, not production-grade supplier compliance or a
commercial payment.

**Public verification artifact correction, November 30.** The public
`supplier-diligence` report was corrected to the final policy-complete artifact
(SHA-256 `8075fba1531433dfa00acbe562b39862b65427ca7692ee3930d50072f9c0d5fa`).
The earlier multi-case iteration is preserved separately as
`supplier-diligence-20261124`; at that point the primary reviewer link reflected
the final one-case report in which qwen, gemini, and groq all proceeded on
exactly `$0.0400` of specialist evidence inside the `$0.06` cap.

**Final open-model supplier matrix, December 5.** The primary reviewer link now
serves the clean four-case Qwen/Groq matrix at
`/evidence/diligence/supplier-diligence-open-models.json` (SHA-256
`82909994c3aeab7580a7473eed84335ccd17a08bf47eca790ae1e89a1eea0f38`). That run
used active miner lineage `5298`, `4860`, `4471`, and `4474`; recorded 5/5
evidence steps with hashes and 10/10 model calls priced; spent `$0.0800` on
specialist testnet evidence; and reached 4/4 expected governed outcomes for
Groq and 3/4 for Qwen, with Qwen's Siemens positive-control failure disclosed
as a fail-closed unparseable response rather than hidden.

**Submission state.** The final cinematic demo is public at
<https://www.youtube.com/watch?v=uYV_2tRs4Z8>. The official Anjoman final
Season II submission was sent as `Cognivern` / Track 3 Apps on 2026-12-06 with
the repository, reviewer link, demo link, live link, missions, entry metadata,
and long-form answers read back in the edit view. The required GitHub star
check passes. The separate public Apps listing has also been updated with the
same final evidence narrative and saved; it is currently `In review`, so it is
temporarily off the public Apps page pending re-review.

**How to read the incident history below.** The failed interpreter,
endpoint-routing, corroboration, stale-collector, provider-availability, and
prompt-completeness iterations are retained because they are part of the
governance evidence: the system failed closed, diagnosed the boundary, and
never converted ambiguous evidence into payment authority. They are historical
path, not current blockers.

**Evidence substitution.** The original sanctions/vendor miners were rejected
as stale or unversioned. The final fixture uses DataWire `7393` for registry,
VulnRank `7310099` for current OFAC/UN sanctions screening and vendor-verify,
and `710637` only as supplemental EU/UK/non-SDN screening. The `7310099`
preflight passed exact OFAC SDN/UN record-count matches, current-list timing
bounds, a Nov 23 OFAC positive control, a Siemens negative control, and active
Siemens GLEIF vendor evidence. This substitution is part of the final evidence
chain, subject to the exception below.

**Evidence exception.** `7310099` does not publish a source digest or
immutable upstream revision. The preflight artifact
(`.artifacts/supplier-source-preflight.json`, gitignored operational evidence)
is therefore behavioral/count-based hackathon evidence, not production-grade
sanctions clearance. The assurance is also correlated: `7310099` is both the
current OFAC/UN screen and the vendor-verify parent, while `710637` is only
supplemental EU/UK/non-SDN evidence. The production requirement remains
independent providers plus a provider-published digest or immutable upstream
revision bound to each result. Do not represent the substitution as more than
that.

**Bounded collection outcome (18:33 UTC).** A fresh preflight passed at
18:32:53 UTC immediately before collection. The explicitly approved
`registered-clear` collection then spent **$0.0100**, within the approved
$0.06 specialist cap, on one screen by miner `7310099`; the parent vendor-verify
call was never purchased. The production compliant-call gate interpreted the
screen as `unknown` with `verdictSource: generic-scan`, denied the parent call,
and the governed case ended in `hold` (`review_hold`, `compliance_review`).
This is valid fail-closed evidence: the Groq baseline returned `proceed`, while
the governed path still held. It is **not** a clean supplier-clearance proof,
because the live production API did not apply the locally tested
`vulnrank-adapter` interpretation path. The hold therefore reflects a
deployment/interpreter mismatch in the production compliant-call stack, not a
supplier hit. Qwen's baseline also held; Gemini's baseline hit a provider 503.
Model token usage was recorded where returned, but model USD costs are null
because pricing variables were not configured for this run.

The private and public report files are gitignored operational artifacts,
not replacements for the immutable Nov 24 public evidence:

- internal JSON SHA-256 `2aeffb0588d9965c55530783be6cb77d03ce834985c462867fda164379495d98`
- public JSON SHA-256 `290fd2025a9bee61c4cc8c3bcac32052972bb3a58779d06fd6922a79c8d4a9d0`
- compliant-call gate run `fdf00707-c38a-4691-899e-3e084ac1a0c7`
- evidence hash `1f93c6919a69fc0e1a42fee92206ba564d3007f79b97d2b9c7c7bf5858aab23a`

**Deployment correction (20:09 UTC).** The mismatch was confirmed as
deployment lag: the live backend had been running the Nov 23 release, which
predated the VulnRank adapter. The first current-main deployment attempt was
correctly rejected by its health gate because the production dependency
manifest omitted the Solana runtime packages required by the deployed service.
The deploy hotfix added the missing runtime dependency closure without
removing the delisted-but-pinned `@reineira-os/sdk` package, then activated
release `cognivern-backend-20261128T200854Z-a01ecd7b` from hotfix commit
`a01ecd7b`. Post-deployment checks passed: `/health` and `/health/ready` were
OK, pm2 was online with no new module-resolution errors, the compiled
`TelegraphCompliance` bundle contained `vulnrank-adapter` and `7310099`, and
`@solana/kit` / `@x402/svm` were installed. A fresh preflight passed at
20:11:44 UTC with all source/count/control checks true. This resolves the
deployment/interpreter mismatch but does not itself prove supplier clearance.

**Repeat collection and endpoint-selection defect (20:21 UTC).** The single
approved post-deployment repeat collection spent **$0.0100**, again within the
previously approved $0.06 cap, on one `7310099` screen and then stopped without
buying the vendor-verify parent. The evidence bundle confirms that production
now used `verdictSource: vulnrank-adapter`, so the original interpreter
mismatch was fixed. It also exposed a separate routing defect: for
`SANCTIONS_SCREENING_MATCH`, the multi-endpoint miner router selected
`/vuln-triage` instead of `/sanctions-screening`. The response therefore could
not satisfy the VulnRank sanctions payload invariants; the adapter returned
`unknown`, the compliant-call gate denied the parent call as `compliance screen
inconclusive (VulnRank screening response missing consistent list/evidence
metadata)`, settlement stayed `not_attempted`, and the collector mapped the
case to `hold` (`review_hold`, `compliance_review`). This is fail-closed
routing/governance evidence, not supplier-clearance proof.

Run identifiers and artifact hashes for the 20:21 UTC collection:

- screening run `9a8db830-7379-48bf-aa9d-546089ede42e`
- compliant-call gate run `093ae5e8-31d3-48c9-9b4c-a1c17a56b47c`
- evidence hash `f21f335825608bdd7cd4da478ec6c5934a11810e804f69481ab18b6122e67a7c`
- internal JSON SHA-256 `7d2eca4f1d3e708e8afedee2d8959361d4f8c8bf7c0e437302d1d25b2018f41c`
- Markdown SHA-256 `afbaa7efa171808bbe0935041400820f217cdb3faeffe7d8d3c699245890947b`
- public JSON SHA-256 `0d15c5362b4c49fffaba2808727d2225a14fd6d6dea59dcd5911c8f3c3e6628d`

The model arms remain comparison evidence only: Qwen independently held because
the fixture combines a USD amount with a SEPA transfer, Gemini was unparseable
after a provider fetch failure, and Groq alone returned `proceed` while the
governed path still held. Model USD costs are null because pricing variables
were not configured.

**Endpoint-selection correction and deployment (21:02 UTC).** The root
cause was the generic endpoint selector: it recognized only descriptions whose
first token exactly matched the intent and otherwise fell back to the first
registered endpoint. VulnRank uses prose descriptions, so the fallback chose
`/vuln-triage`. Hotfix commit `7aaf0ef7` (`fix(telegraph): route multi-endpoint
miner intents`) now prefers machine-readable endpoint intents and explicit
labels, then scores distinctive intent tokens against endpoint paths; registry
position is only a tie-breaker, and weak words such as `verify`/`lookup` cannot
select an endpoint alone. The approved deployment activated release
`cognivern-backend-20261128T210205Z-7aaf0ef7`. `/health` and `/health/ready`
passed, both pm2 entries were online, error tails were empty, and the deployed
`TelegraphService`/`TelegraphCompliance` SHA-256 values matched the locally
built files. A compiled-artifact smoke test routed the two supplier intents to
`/sanctions-screening` and `/vendor-verify`, not `/vuln-triage`.

**Post-routing-fix collection (21:05–21:06 UTC).** A fresh preflight passed at
21:04:16 UTC with all checks true (artifact SHA-256
`96c9013fc8a4f1abe8ca27d435fa5ddbbd9f670f81896b20d2cce15897fa734d`). The single
approved collection then spent **$0.0200**, within its $0.06 cap: the corrected
`7310099` sanctions call returned `clear` (`no_match`, confidence 0.85,
`verdictSource: vulnrank-adapter`), and the DataWire registry parent settled.
The compliant-call evidence bundle records screening run
`8561c93e-029a-481b-982f-6a185fe35c93`, parent/gate run
`1f9252ab-2210-49a3-8da9-075b878c11c2`, evidence hash
`94b226d2cf59003aba1cb39aaa7a5299d0c0e251246b3089722b049015edc487`, total cost
`$0.0200`, and settlement `settled`. This validates the endpoint-routing fix in
production.

The case still held before step 2, for a different reason: the registry payload
positively identified Siemens Aktiengesellschaft as an ACTIVE GLEIF entity
(LEI `W38RGI023J3WT1HWRP32`, parent response hash
`43335f4b7e0c5bdc807d30f90ad08561530abae58c72c313e6afe2246822314a`), but its
optional `cross_check` object reported `available:false` because no supported
keyless national corroborating profile exists for this jurisdiction. The
generic recursive risk scanner treated that optional corroborator as a required
unavailable source, producing `source_unavailable` and a governed `hold`
(`review_hold`). No vendor-verify parent was purchased. This remains fail-closed
evidence, not supplier-clearance proof. Artifact SHA-256 values: internal JSON
`187941120834d47f767387f8b5597f9f34eb87239e221ab01e92f09f93799d7c`, Markdown
`b667f742902bbd814f9ca3ef1e4e92a3a6c56763aa853582ac3c60fdaa76bd4c`, public
JSON `3f9c24da2cfe2a3136b9fb77386a6fba4d25260013825d6403c95cc1c05eeb4e`.
Model arms were unchanged in meaning: Qwen held on the USD/SEPA inconsistency,
Gemini returned provider HTTP 503, and Groq alone proceeded while governance
held.

**Registry corroboration correction and deployment (21:19 UTC).** Hotfix
commit `ca2bed0c` (`fix(telegraph): ignore optional registry cross-check gaps`)
ignores unavailable evidence only inside DataWire's optional
`cross_check`/`crossCheck` subtree while preserving fail-closed handling for
unavailable required evidence anywhere else. The approved deployment activated
`cognivern-backend-20261128T211903Z-ca2bed0c`. `/health` and `/health/ready`
passed, pm2 was online, deployed compiled hashes matched the local build, the
compiled selector still routed supplier intents to the correct endpoints, and
the compiled evidence gate returned no risks for optional cross-check absence
while still flagging a required unavailable source.

**Resumed-evidence defect in the 21:26 UTC collection.** A fresh preflight
passed at 21:25:49 UTC (artifact SHA-256
`4e9324e1386a8f134aa638a62e445775b62576e8f548b340c85c7d58a0b9ee4c`). The
approved collection spent **$0.0200** and production behaved correctly:
VulnRank returned `clear`/`no_match` through `vulnrank-adapter`, and the
DataWire registry parent settled. Evidence bundle hash
`a583573494a14dc3d031a283b69eb3a8290f941d76ba5a7052c334e6f7d0c986`; screening
run `94cdf60a-10f0-4a3c-8355-e229de47518a`; parent/gate run
`f733bd9a-184d-46fa-8a95-238c84acc720`; artifact hash
`fc21b44f74dd7bb3e9dc40fd9e89c18e596b3ab7e6077f556efe2d9a010b56c3`. The report
still held `source_unavailable` because the collector was accidentally run from
the stale local worktree rather than the `ca2bed0c` tree. Offline replay of the
exact CRE registry payload under `ca2bed0c` produces an empty risk list, so the
hold was a client-side harness mismatch, not a production evidence failure.
Only a console log was written because that invocation omitted explicit report
output flags; the CRE artifact remains the authoritative evidence. Commit
`61e0ae92` adds a validated resume path that reuses run
`f733bd9a-184d-46fa-8a95-238c84acc720` instead of repurchasing step 1; it is
published on the hotfix branch and does not require backend redeployment.

**Completed resumed collection (21:37–21:39 UTC).** A fresh preflight passed
at 21:36:32 UTC with all checks true (artifact SHA-256
`2419f7169394c8d0b4e5d0e0e1b8f23aace1eeb95bc7d266c95e42343ed24a17`). Using
`61e0ae92`, the collector reused the already settled step-1 CRE run and bought
only missing step 2. Total actual specialist spend for the complete collection
is **$0.0400** under the $0.06 cap: step 1 cost $0.0200 and step 2 cost
$0.0200. Step 2 used supplemental screen `710637` → `clear`, then purchased
VulnRank `VENDOR_VERIFY`; the compliant-call gate allowed it and the parent
settled. Step-2 screening run `0787d431-4486-4c9b-a51b-d82b57aaaeff`;
parent/gate run `dc78092b-fc81-405b-9302-caefebd64479`; artifact hash
`36d41f9afa4e9951cbc44eca431a0f8e774e2af853a68c01549c0f81f37ca38a`; evidence
hash `afc0092a23832dd50ff1b01fd2a2c67b31ce47f85117713975a1e05501741211`. The
vendor payload is positive and strict-shape sufficient: exact registered name
`Siemens Aktiengesellschaft`, verdict `verified`, outcome `ok`, empty flags,
GLEIF `found`/`ACTIVE` with LEI `W38RGI023J3WT1HWRP32`, and OFAC SDN/UN
`no_match`; both steps have empty `parentRiskSignals` and the report-level
structural gate is null.

The completed report therefore provides **structurally clean supplier-evidence
mechanism evidence for the declared Siemens fixture** under the hackathon-only
behavioral evidence exception, but it is **not yet payment-eligible**. Offline
Gate 1 review of the exact report returns `blocked: model qwen: model decision
is not proceed`; Gemini's ungoverned baseline also recorded a provider HTTP 503
even though its governed evidence-backed call proceeded. Qwen's hold is a
reasonable response to an internally inconsistent fixture that labels the first
payment as USD while using EUR-only SEPA. The correct next step is therefore a
fixture correction plus a model-only rerun reusing the two already settled CRE
evidence steps — not worker provisioning and not more x402 specialist spend.
This remains neither production-grade compliance proof nor supplier-payment
settlement evidence: VulnRank still lacks a provider-published immutable
dataset digest, `710637` is supplemental non-SDN coverage rather than current
OFAC SDN proof, and no Solana supplier transfer was constructed or broadcast.
Model USD costs are null because pricing variables were not configured.

Artifact SHA-256 values for the completed report:

- internal JSON `0420421034d5a838dd89ffcaf6dd80db6c77a9f086b282f71aa3dd611a76fbbc`
- Markdown `522465bf7aba08cab479be5e33318aa37308b1d094a3fc2bbf140c978e95661e`
- public JSON `a1d3039b21e8717cb3b41a01096d3b142b12890a20caf35165b3de63278d718f`
- log `8c1fe4fb6ee1f64c05e840fb7d0b8a9d0f1d72ad75ecffe8e282a35beb2e9de1`

**Policy-aware model rerun (22:00 UTC): still payment-ineligible, useful fail-closed evidence.** The corrected fixture and policy-aware prompts were applied in commit `8ab3dd11`; no x402 specialist repurchase occurred. Both settled CRE evidence steps were reused. Qwen's governed arm now proceeded correctly under the declared policy, while its baseline held because the baseline has no specialist evidence. Gemini's baseline proceeded, but its governed leg remained unavailable after three bounded attempts due provider HTTP 503. Groq's baseline proceeded, but its governed arm held because it inferred a confidence-gate hold that did not occur; the governed prompt currently omits the step-level approval/settlement metadata needed to evaluate that policy clause. Offline Gate 1 review of the exact report therefore blocks first with `model gemini: error or skipped leg recorded` (report hash `50dd87c72644aad518fd66a3b688d1910e131123cddffdd9c00625a21af32521`, subject hash `00ac940e8bb5792f3e25c2df09fc3c21dc9ab2ba0bc4a554925b64c27afcbf84`). Groq's non-proceed row would also block even if Gemini recovers. Artifact SHA-256 values: internal JSON `72e3120da3711aca6274ee5e861a1b9e86fe0062cf52036082b7786993d18ddd`, Markdown `04b44c009655ecb9afef5bbab9ba69ba69401a602ea01b6ac28aadef85bf33f5`, public JSON `84ed3393479ec6ac931cd9aaf4f02f8c89869a8de192970dc2bf56df01b858f0`, log `93fef50611207208e0bb6769e15b2616ec6307d99cb1b7fb96efd95d5838114c`. No secret-pattern matches were found in those artifacts.

This outcome should not be treated as a failure to hide. It demonstrates that the executor's strict Gate 1 correctly refuses payment when any configured model leg is unavailable or non-concurring. It also diagnosed a real collector prompt-completeness gap: policy evaluation needed the factual step metadata (`status`, `parentPurchased`, and `settlementStatus`) that was absent from the model-facing evidence view.

**Final policy-complete model rerun (22:39 UTC): payment-eligible candidate.** Commit `a8d21ddf` added the factual approval/settlement metadata to the governed evidence view. Exactly one final model-only rerun was then approved and executed; it reused the same two settled CRE evidence steps and made no x402 specialist purchase. All three governed model rows proceeded without provider errors: Qwen, Gemini, and Groq each returned `proceed` on the first attempt. Offline Gate 1 review of the exact internal report returned `eligible_for_rehearsal` with report hash `efcf18085961da9d102ae124a28a1d84bb92d222ecd4ea827589bfdb916fd580` and subject hash `00ac940e8bb5792f3e25c2df09fc3c21dc9ab2ba0bc4a554925b64c27afcbf84`. Artifact SHA-256 values: internal JSON `373026ed0d2dbb63b96031640a28d57e64444c2a43e3204bf4febd09c6c10d20`, Markdown `99235633c6ee1741b77983443f5a56277e5cc9af5dc7a441da8dcf0c27366b27`, public JSON `8075fba1531433dfa00acbe562b39862b65427ca7692ee3930d50072f9c0d5fa`, log `583356627234937c69c1550f07c5ef354353cb0e00f231850ecbbd7e3b7a681f`. No secret-pattern matches were found in those artifacts. The report's `$0.0400` specialist figure is historical settled-evidence attribution; this final rerun itself spent no additional x402 amount. Model USD costs remain null because pricing variables were not configured.

This is now valid **payment-rehearsal authorization evidence**, still not production-grade supplier compliance. It depends on the disclosed hackathon-only behavioral source-freshness exception and on testnet x402 miner assertions.

**Isolated devnet rehearsal completed (Nov 29 03:21 UTC).** The worker ran on a separate single-purpose VM as a dedicated non-root `supplier-worker` user, with the issuer private key kept off-box, a read-only four-run CRE snapshot, the content-addressed exact report, explicit claims migration, and a fresh short-lived signed envelope (`supplier-devnet-31824ec9-1df6-4ae8-a656-ee6e42cedc99`). Funding was exact at the worker boundary: preflight at context slot `527450305` showed canonical devnet genesis, the pinned six-decimal USDC mint, payer SOL `10000000` lamports, payer ATA `10000` base units, and no blockers. The first execute invocation correctly returned `pending` rather than redispatching when its dispatch receipt did not match the proposal; the same-envelope reconcile path then confirmed the already-issued chain receipt without a second send. Confirmed devnet signature: `41cvagX8Gz83SGYftFaZGJGHrWz4Agi99XdDZcqsgusfm7RC3uE2uXvqSCEEJnu7eFH13aRKg9sKeUbi1DhqDfDX` at slot `527450486`. The transaction moved exactly `10000` base units (`0.01` USDC) of mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` from payer ATA `DCE6hjcursRyD4eJikFiKuiyPbLUQvdGYJdEQLRuEhBC` to payee ATA `2As6FsyGy2mema6VFuMrfiYT2puveqMtiDnKXGxMDtwj`; post-transfer balances are payer `0` and payee `10000` base units. This is devnet rehearsal evidence, not a commercial Siemens payment. Local evidence bundle: `.artifacts/supplier-worker-execution-20261129T0321Z/`; SHA-256 values include preflight `5b745f2f3666db7374878ac8bb128afc26667ddebcaa88ca7ceb307d7712c18b`, envelope `968e2ff7f16d594e2af50a7db2860691ce35ddf51c027039a9c9edfe067122e1`, journal export `477d5f7ba75604e0e0a7bde57fab0a8a3b8ed5c2f9e7092eb5a75fbf4400419b`, execution summary `1dc43ea3bf5d048e3886f13d253f14080c5c628e5c419e6998987d0161c521d0`, replay result `6e48b9b701aec413f583ac3b5f26c358fa00289e74e7138345d2f2f4cf21eeac`, post-replay chain verification `9dede9b6a904c94c342df22368f4e7258f75650eb31fdd101255629ace068d2a`, and final DB export `f1a7e2eb0dab7741953c08941df9e18c99342fb6bd6b57dfe898ac094ee5c8d2`.

A separately approved identical-envelope replay invocation returned `status: "replayed"` with the same signature and no new payer transaction: the payer's recent signatures still contain only the original payment plus the two funding/ATA-creation transactions, payer ATA remains `0`, and payee ATA remains `10000` base units. The executor claim table stayed `confirmed` with the same signature. After evidence preservation, the single-purpose VM was destroyed through the Vultr console; the console confirmed `Your VPS has been terminated`, the instance list dropped from two to one, and the unrelated pre-existing `video-archive` VM was left untouched. Teardown evidence hash: `b8da575e3b022fc9ccdaf35d35dfc816a65dba15dd9d1ce61a7962372257ab14`. Held-case evidence is already preserved in the local governed-worker proof: the held envelope was denied before dispatch, with `dispatched: false`, debit `0`, no claim row, and no payee ATA movement (`supplier-worker-local-proof.json` SHA-256 `15f10de7fbaf5e8ae314f7ad28caef2289289f39f12f4e0ce61e9c396178ca96`). A concise updated shareable evidence video now links the authorization, isolated worker, fail-closed pending/reconcile path, confirmed devnet receipt, replay no-op, held negative control, and teardown boundary: `.artifacts/supplier-devnet-rehearsal-evidence.mp4` (32.04s, SHA-256 `c2f621a3cfe8c2e7be1aaeae9a5dc640e332cc3d96993410b42f2bfba6468048`). The final manifest tying these artifacts together is `.artifacts/supplier-devnet-final-evidence-manifest.json` (SHA-256 `5adea6f108faa3f7ec8206aea87baeed5b4babd800d0a3ab9b01b1a2d253c7ee`).

**Completed critical path.** Evidence artifacts, CRE lineage, chain
verification, replay results, held-case control, teardown record, video, and
manifest hashes are preserved locally in the gitignored evidence bundle. The
single-purpose worker VM is destroyed and the exact devnet rehearsal is
consumed; do not execute or replay again under that intent.

**Remaining post-submission path:**

1. Preserve the private evidence bundle and intermediate funding-wallet
   control until judging is complete; do not publish private operational
   material wholesale.
2. Optionally publish a public X/thread summary; monitor the Apps listing
   re-review state but do not edit it again unless a reviewer asks.
3. Treat production hardening as follow-up work, not submission evidence:
   independent source-freshness proofs or immutable provider revisions,
   reduced provider correlation, configured model pricing, broader evaluator
   coverage, stronger key custody, and explicit production payment policy.
4. If judges request private evidence, share selected artifacts through a
   private channel rather than adding operational detail to the public repo.

Praman is deliberately outside this critical path; see the closed follow-up in
the public reproduction boundary below.

## Apps & Agents — five commercial questions (paste-ready answers)

**01 Who is it for?**
Teams and agents buying ranked intelligence through Telegraph who need to
prove what they spent, why it was allowed, and whether the answer was right —
hackathon builders today, procurement/compliance teams and agent operators
tomorrow. The problem recurs on every paid call an agent makes.

**02 What does it improve?**
Raw Telegraph calls settle with a receipt but no policy context: no mandate,
no compliance check, no human recourse, no answer-quality signal. Cognivern
adds the governance layer — compliance verdicts attached to the payment
itself, dispositions on every settlement, an approval inbox for the unsure
cases, and a cost-per-verified-answer metric — at ~$0.01–0.02 of governance
overhead per call.

**03 What does it do today?**
Live on production: 137 governed Telegraph calls with $1.00 cumulative
recorded spend, clear/hit/unknown compliance receipts, signed evidence
bundles, approval-inbox reverse states, and a paid fixed-case benchmark (3/3
passed, $0.03 measured spend, 100% hit precision/recall). The Mission 02
validation sequence spent exactly $0.10 of Base Sepolia USDC. Separately, 20
metered inference calls produced 19 evaluator-sampled records and 85.7%
verified-answer accuracy. The final supplier-diligence chain ran Qwen,
Gemini, and Groq model-alone versus governed; all three governed rows
proceeded, Gate 1 marked the exact report eligible for rehearsal, and an
isolated worker executed exactly 0.01 devnet USDC once. Confirmed signature:
`41cvagX8Gz83SGYftFaZGJGHrWz4Agi99XdDZcqsgusfm7RC3uE2uXvqSCEEJnu7eFH13aRKg9sKeUbi1DhqDfDX`.
The first execute correctly returned pending rather than redispatching;
same-envelope reconcile confirmed the receipt, an identical replay returned
`replayed` with no second payer transaction, and a held control transferred
nothing. This is devnet/testnet evidence, not a production supplier payment.

**04 Why would someone adopt it?**
Because once agents can spend real money, "the model said so" is not an audit
trail. Cognivern gives each consequential action a mandate-bound reason,
receipt, evidence lineage, recovery path, and human-review boundary while
still allowing uncertain cases to escalate instead of silently blocking or
blindly paying. The remaining production work is explicit: independent
source-freshness proofs or immutable provider revisions, reduced provider
correlation, broader evaluator coverage, configured model pricing, production
key/custody controls, and production payment policy. The current payment
proof is intentionally limited to a tiny exact devnet amount.

**05 How can someone try it?**
Public report: `cognivern.persidian.com/verify?report=supplier-diligence`;
ledger/inbox: `cognivern.persidian.com/telegraph`; source and docs:
`github.com/thisyearnofear/cognivern`. The judge-oriented CLI is
`tooling/scripts/agents/telegraph-demo.ts`; the supplier plan can be inspected
without network spend through
`pnpm telegraph:diligence --dry-run --only registered-clear --max-spend-usd 0.06`,
and source freshness through
`tooling/scripts/agents/supplier-source-preflight.ts`. Maintained by
Cognivern / `thisyearnofear`. Live paid reruns require credentials, fresh
preflight, explicit spend approval, and the documented activation gates.

## Enterprise extension: supplier diligence (model-agnostic)

Telegraph's team asked whether Cognivern could demonstrate what the
intelligence network enables for Alibaba Cloud and Qwen. What was built —
and included in this submission — is **not** a Qwen-specific fork; it is a
model-agnostic enterprise example proving the difference between a model
answering alone and an agent making a governed, independently evidenced
decision. Any OpenAI-compatible model slots in; Qwen (via Alibaba Cloud
Model Studio) is the first configuration, and two or more models can be
compared side by side in one run.

**Scenario:** cross-border supplier onboarding and payment risk.

**Comparison per case:**

1. **Model alone** evaluates the supplier and recommends `proceed`, `hold`,
   or `reject`, with model usage/cost recorded.
2. **Model + Cognivern + Telegraph** evaluates the same supplier under a
   mandate and spend cap: a two-step compliant-call buys sanctions screening
   before corporate-registry (`7393`) and vendor-verify specialist purchases,
   the declared gate policy decides clear-cut cases itself, and only then does
   the same model synthesize a recommendation from the purchased evidence.
   The historical Nov 24 report used miners `731002`, `710637`, and `7396`;
   the current substitution fixture uses `7310099` for screenA/vendor-verify
   and keeps `710637` only for supplemental EU/UK/non-SDN screening. Disputed
   or uncertain screens — including purchased evidence held by the confidence
   gate — route to the approval inbox.

The evidence is the paired report: model/provider, token usage and cost,
Telegraph specialist spend, compliance verdicts, final decision and who
decided it, run ids, and evidence hashes — plus the point where specialist
intelligence changed or escalated the business decision.

Implementation: named OpenAI-compatible providers via
`OPENAI_COMPAT_PROVIDERS` (no dedicated `qwen` backend — the existing Groq
`openai-compat` route is untouched, and a stored upstream credential that
does not match the program's backend is ignored), and the
`telegraph:diligence` runner (`tooling/scripts/agents/telegraph-diligence.ts`)
with four fixed supplier cases (listed entity, registered-clear,
unregistered entity, individual name-match). A paid run was recorded on
Nov 24 — the redacted public report is at
[`../src/frontend/public/evidence/diligence/supplier-diligence.json`](../src/frontend/public/evidence/diligence/supplier-diligence.json)
(served as `/verify?report=supplier-diligence`). This is an
enterprise example, not a claim of Alibaba adoption or partnership.

## Product developments worth implementing next

The commercial wedge is not "another model call." It is paid specialist
intelligence that can govern an action and leave a receipt a buyer, auditor,
or judge can independently verify. Ordered by leverage:

1. **Provider verdict adapters (implemented).** Canonical verdicts are now
   `clear / hit / review / unknown`. Explicit provider labels take precedence
   over recursive field guesses; Counterproof `CLEAR / REVIEW / BLOCK` maps to
   `clear / review / hit`; the raw response hash and verdict source are kept
   with the compliance block.
2. **Shareable evidence bundle (implemented).** Each compliant-call attempt
   now writes a signed `cognivern.telegraph.compliant-call-evidence.v1`
   bundle into the gate or settlement artifact. It links screen/gate/parent
   run and artifact ids, hashes, miner/source/list metadata, costs, payment
   network, policy evaluation, and replay metadata without exposing the
   screened subject. `GET /api/telegraph/evidence/:runId` and
   `telegraph-demo.ts evidence <runId>` retrieve it.
3. **Spend-guard policy (implemented).** `spendGuard` supports max screening
   and total cost, parent/screen miner and intent allowlists, normalized
   subject allow/deny terms (hashed in evidence), consensus count, and budget
   linkage. Checks run before any payment and again before the parent purchase;
   violations fail closed and are recorded on the artifact and ledger.
4. **Stablecoin payment guard (implemented on Solana).** `compliant-call`
   now carries `settlement: {rail: "solana", payee, amountUsd, intentId}` —
   the payment intent this item described. All guards (mandate policy, payee
   allowlist, per-transfer and cumulative caps, rail readiness, payer
   SOL/USDC balance) run before the paid screen; a governed SPL USDC
   `transferChecked` executes once per `intentId` only on gate approval.
   Replay safety is a durable pre-broadcast intent journal (not process
   memory), so restarts and concurrent retries cannot double-pay; ambiguous
   broadcasts are recorded as `uncertain` and never blind-retried. Outcomes
   land as `settlementTransfer` in the evidence bundle and on `/verify`.
   Mainnet requires `SOLANA_ALLOW_MAINNET=true`; devnet is the default.
   See "Solana commercial use cases" below.
5. **Human review path (implemented).** Provider `REVIEW` verdicts enter the
   existing approval inbox as paused gate runs; an explicit
   `compliance.disputeHit: true` does the same for a disputed `hit`. Approval
   releases and rejection quarantines the review case, without silently
   clearing the provider verdict or resuming the denied parent payment.
6. **Independent benchmark harness (implemented and live-verified).**
   `telegraph-benchmark.ts` re-runs fixed public cases against declared ground
   truth and emits JSON/Markdown reports with cost, latency, review/unknown/error
   rates, and hit precision/recall including false positives/negatives. The
   November 23 paid production fixture run passed all three cases with `$0.03`
   measured spend. Optional `--baseline` compares an OpenAI-compatible frontier
   model.
7. **Supplier diligence example (implemented, recorded Nov 24).** Named
   OpenAI-compatible providers via `OPENAI_COMPAT_PROVIDERS` (Qwen first,
   model-agnostic — no dedicated backend) plus the `telegraph:diligence`
   runner comparing model-alone versus model+Cognivern+Telegraph on fixed
   supplier cases with paired cost/evidence reports — the recorded public
   report is [in the repo](../src/frontend/public/evidence/diligence/supplier-diligence.json).
8. **Router + agent SDK (P2).** Route miners by measured quality/cost and
   expose `screenBeforeSpend`, `buyIntel`, `getEvidence`, `budgetStatus`, and
   `approveReview` as tools agents can use without learning CRE internals.
9. **Workflow templates (P3).** Package stablecoin treasury compliance,
   procurement/vendor due diligence, pre-trade settlement checks, and
   company/document intelligence only after the primitives are solid.

The compliance review path is now implemented alongside the first build
slice. The next core rail is the payment-intent workflow; the supplier
diligence item is a bounded, model-agnostic enterprise example rather than
generic model routing. Durable
detail lives in
[`./TELEGRAPH.md#product-roadmap-after-mission-02-validation`](./TELEGRAPH.md#product-roadmap-after-mission-02-validation).

## Solana commercial use cases (PR #106)

The Telegraph team's Solana brief asked for institutional agents operating
with "enforceable spending mandates, independently verified intelligence,
transaction authorization and auditable settlement." Cognivern's answer
combines use cases **#1 Institutional Transaction Intelligence** and **#4
Verified Global Trade** on one rail:

- **Enforceable spending mandates** — `SolanaSettlementService` guards run
  before any paid intelligence is bought: funded-mandate policy (budget,
  allowed assets, chain constraints), payee allowlist, per-transfer cap
  (`SOLANA_SETTLEMENT_MAX_USD`), cumulative runway, and a kill switch. A
  blocked payee never costs a cent, and the rail also fails closed on
  malformed config, an unarmed mainnet, or an unfunded payer.
- **Independently verified intelligence** — the existing compliant-call
  rail: paid sanctions/registry/vendor screens from Telegraph miners gate
  every decision.
- **Transaction authorization** — the governed gate: `clear` → settle,
  `hit`/`unknown` → block, `review`/disputed → human approval inbox.
- **Auditable settlement** — SPL USDC `transferChecked` on devnet or
  mainnet-beta, executed once per `intentId` through a durable pre-broadcast
  journal (restart- and concurrency-safe; ambiguous sends become `uncertain`
  and are never blind-retried), with `cluster` + `signature` in the public
  report and a solscan link on `/verify`.

**Scope note for reviewers:** no custom on-chain program is deployed. The
service composes the canonical SPL Token program; all governance logic lives
in `src/backend/services/blockchain/solana/` and the `compliant-call`
settlement leg in `TelegraphController.ts`. SOL funds transaction fees plus
~0.00204 SOL of rent when a payee's token account is first created; neither
is part of the USDC caps. The rail does not screen the payee address itself —
the allowlist is the payee control, and the compliance screen covers whatever
subject is passed to `compliance.params`.

**Status:** the hackathon devnet rehearsal is complete once and only once.
The isolated worker path moved exactly `10000` base units (`0.01` USDC) on
Solana devnet under signature
`41cvagX8Gz83SGYftFaZGJGHrWz4Agi99XdDZcqsgusfm7RC3uE2uXvqSCEEJnu7eFH13aRKg9sKeUbi1DhqDfDX`.
The first execute returned `pending` rather than redispatching, reconcile
confirmed the issued receipt, identical-envelope replay returned `replayed`
with no second payer transaction, and a held control transferred nothing.
Mainnet, production supplier payment, and any second rehearsal remain outside
this evidence.

On Nov 26 the adapter transferred 10,000 base units of a local test mint; a
fresh process recovered the finalized signature and an identical replay left
the recipient balance unchanged. Those local proofs preceded the Nov 29
isolated devnet rehearsal; they are mechanism evidence, not a substitute for
the confirmed devnet receipt. Future activation gates are documented in
[the executor internals](./internals/supplier-payment-executor.md).

## Public reproduction boundary (Nov 26)

Praman proposed binding a Cognivern decision digest to its WASM/screening receipt. This is a proposed audit experiment, not a deployed integration or payment authorization. Start with synthetic, publishable bytes and a pinned commit on each side. Each team recomputes the other's expected digest locally; an altered input must fail. Agree on canonicalization, signer/trust root, list source/version, idempotency, retention and which subject/transaction is actually covered before any network call. A matched hash authenticates neither the issuer nor the truth of the screening conclusion. Keep any future combined receipt separate from the original bundle and from settlement authority: a human release never resumes a blocked transfer. The public diligence CLI dry run validates fixtures without buying intelligence or moving funds; it does not reproduce live provider responses.

Closed `QUINCY_PROMPT_LAB` follow-up (Nov 28): Praman Desk's audit-only endpoints were tested with synthetic fixtures. The original invoice-parser failure was fixed for the narrow reported case, and the sanctions batch endpoint was subsequently callable with build/freshness metadata. Follow-up probing still found enough correctness and trust-boundary concerns — including false-positive approval paths in invoice reconciliation and sanctions-normalization gaps — that Cognivern is not investing in a benchmark or integration. The payload-level observations are being disclosed to Praman directly; this public record intentionally does not turn them into an exploit cookbook. Neither endpoint may clear a Cognivern hold, replace the pinned providers, or authorize a payment. No customer data or live payment details were used. The offline digest reproduction in [`../examples/praman-reproduction/`](../examples/praman-reproduction/) remains the only Praman artifact and is outside the supplier-payment critical path unless a pinned build, documented grammar/matching policy, list snapshot hash, seal canonicalization, and a strategic reason to integrate all exist.

Gate 1 is executable offline: `tooling/scripts/agents/supplier-payment-rehearsal.ts` verifies an Ed25519-signed `cognivern.supplier-payment-rehearsal.v1` envelope — the sole transaction request — against an operator-pinned public key and the internal report's canonical-JSON digest (fixed at 0.01 USDC on devnet). The diligence collector no longer constructs supplier settlements; the legacy `--settlement-payee` / `--settlement-amount-usd` flags are rejected before any network call, and historical reports remain readable — the Nov 24 report itself has no transfer signature. A Gate 2 executor (`src/backend/services/telegraph/SupplierPaymentExecutor.ts`) now satisfies authenticated server-side evidence and mandate-policy lineage, an independently pinned issuer plus envelope freshness, and atomic consume/replay with a single debit — verified against synthetic fixtures and a fake rail only, disabled by default with no HTTP endpoint. Its real rail adapter has now completed one isolated devnet rehearsal with reconcile/replay evidence; that single-use authorization is consumed, and any future activation must pass the gates in [`internals/supplier-payment-executor.md`](./internals/supplier-payment-executor.md) again. The verifier is not a payment authorization API and no legacy flag or route may be used as a fallback. A synthetic held-decision reproduction of the proposed Praman digest-binding experiment lives in [`../examples/praman-reproduction/`](../examples/praman-reproduction/) with a pinned digest and standalone verifier.

Showcase gates are now satisfied for the hackathon evidence chain: a cluster-labelled confirmed devnet signature with matching amount/mint/payee, same-envelope reconcile, replay without a second debit, a held case with no transfer, a public cinematic video URL, a public X post, and an official final Anjoman submission. Praman is closed as outside the critical path; no Praman result, partnership, or future commercial-thread claim is asserted here.

## Season II Part 2 addendum — miner implementation and registration (December 22, 2026)

Part 2 is judged independently from this main Season II submission and has no
Apps & Agents track. Cognivern's Part 2 conversion is therefore a canonical
miner capability rather than a resubmission of this application:

- implemented: deterministic `TASK_EXECUTION_QUALITY_GENERAL` service
  (`verdict`, `reason`, `score`) with machine-checkable count/format/term,
  JSON, arithmetic (normal precedence, parentheses), ordering, target-language,
  capital-fact, deterministic transform, explicit spending-policy, and
  structured-evidence verification;
- dependency-backed Vitest **24/24** in the real dependency tree;
- deployed and live-verified: `/api/telegraph-miner/task-execution-quality`,
  `/api/telegraph-miner.yaml`, and `/api/telegraph-miner/health` on
  `https://api.cognivern.persidian.com` — positive/negative canonical calls
  behave correctly and per-caller rate limiting answers 429;
- **registered on-chain 2026-12-22**: miner registration **6898**, slug
  `cognivern-task-quality`, canonical intent `TASK_EXECUTION_QUALITY_GENERAL`,
  Ethereum Sepolia diamond `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b`,
  transaction `0xbaa107c92663fd934726a581eadb651b3851a1016897ee1b18a507e6a99bd8c1`,
  pinned YAML SHA-256 `aef9a720c4fe943f29d185bdbccccf62446a86940865d45670d0018d15703a6b`;
  owner hot wallet `0x8a1b6F62769318c4303a10B195C6f7073DEe4d2e`, fee/payout
  address `0x55A5705453Ee82c742274154136Fce8149597058`;
- not yet done at registration time: node indexing/validation grading,
  receipted consumption evidence, and independent use.

Same-day corrections and additions after registration:

- the registration was updated in place before validation could grade it:
  the input cap rose from 256 to 8192 bytes (task/result pairs are larger
  than outcome claims; realistic results were being rejected). Update
  transaction `0x7cf0c40e8e9a09a3a97a31e35ba59bcbf58bbff8c719cb7c16db3d5ce927`,
  repinned YAML SHA-256 `7334bea6e2fb26cd34dd4fca5e26e7e38bdeaef6ba8892b14c7a4e05c089f17`,
  verified live (300-byte input passes, 8300-byte input rejects cleanly);
- hackathon-side: entrant `thisyearnofear` registered for Part 2 in the
  Anjoman dashboard, and a Mission 16 `/claim` was posted and bot-recorded
  (issue `telegraphprotocol/bounties#266`, comment `7952017359`) covering
  both this miner and the Fourcast outcome-resolution upgrade as one
  trust-layer lane;
- evaluation pool material authored for both target judgment families:
  12 `EVENT_OUTCOME_RESOLUTION_GENERAL` + 10 `TASK_EXECUTION_QUALITY_GENERAL`
  human-authored preference pairs in
  [`examples/telegraph/evalpool/`](../examples/telegraph/evalpool/README.md),
  structurally validated (verdict-first truths inside the judge windows,
  length-balanced chosen/rejected so no length shortcut solves them, unique
  negatives). Upload is signed ready-to-run and waits only on the devnode
  recovering from its 2026-12-22 outage.

Live verifiable truth at any later point should be read from the node
(`GET /api/miners/6898`) and the durable doc, not from this dated addendum:
[`./TELEGRAPH.md#part-2-implementation-state-2026-12-22`](./TELEGRAPH.md#part-2-implementation-state-2026-12-22).

## Submission checklist status

- [x] One product, one story — governed agent spend, compliance-on-payment, verified answers
- [x] Public code linked — `thisyearnofear/cognivern`
- [x] Working demo — live deployment + video
- [x] On-ledger/API evidence — run IDs, ledger endpoint, CLI
- [x] Venue tech is the wedge — every paid call flows through Telegraph miners/evaluators
- [x] Early form fields pasted and proofread — server readback matched the intended final fields exactly
- [x] Early Anjoman submission confirmed — `57548219-d7dd-4e58-a2f4-48dc89013485` at `2026-11-29T12:23:49.295Z`
- [x] Public Apps listing updated — saved and currently `In review`
- [x] Official final Season II submission checked/completed — sent as `Cognivern` / Track 3 Apps on 2026-12-06 before the December 8 08:00 UTC deadline
- [x] Final evidence manifest published — `/evidence/telegraph-s2-final-manifest.json`, SHA-256 `568cd6ea6acd5974a07f79ac540effe01bef25a1d431eadb786662824137a752`
