# Canton Backend

> **Status:** HackCanton S3 has **concluded** (not shortlisted — retro in `history/HACKATHON_SUBMISSION_HACKCANTON_S3.md`); HackCanton S4 has been postponed to 2027 — dates to be announced. The Canton sealed-bid path remains a permanent product rail, but its ledger infrastructure is **paused** as of Nov 28 2026 — see [Current operational status](#current-operational-status--paused-nov-28-2026). For current hackathon/program status see [`README.md`](./README.md#program-status).

> **History (Aug 25 2026, superseded Oct 6):** the shared HackCanton S2 DevNet node was **unreachable** since Aug 21, so the **Hetzner sandbox served** as the live fallback ledger. Details preserved below as the revert path.

## Current operational status — paused (Nov 28 2026)

The ledger-backed Canton path is paused. Verification on Nov 28 found:

- the shared HackCanton DevNet JSON Ledger API and validator health endpoints return `503 no healthy upstream` from both the backend host and an external client;
- the public rounds endpoint returns an empty list;
- the backend was still configured for the remote DevNet, so `backendConfigured: true` meant only that env config existed — not that the ledger was healthy;
- the legacy Hetzner sandbox was process-live and healthy on localhost, but the backend did not point at it and no active consumer was found;
- that legacy sandbox was a stale v0.0.1/SDK 2.10.4 deployment, so it was retired rather than preserved as a misleading fallback.

While paused, the deployed backend intentionally leaves `CANTON_JSON_API_URL` blank so the Canton backend is not registered. The Canton codepath, Daml model, static sandbox replay, visibility evidence, and historical DevNet proof artifacts remain in the repo. Live ledger queries/writes, party-scoped live demos, and settlement flows are unavailable until the rail is rebuilt.

Do not recreate the retired shape. Before re-enabling Canton, choose whether the replacement is a durable PostgreSQL-backed participant or a disposable demo sandbox, build it from the current repo with the pinned SDK and non-interactive `dpm` commands, verify hydration in a private environment, then restore the backend env and update this section.

Cognivern's sealed-bid vendor selection runs on a pluggable backend interface. The **Canton** backend uses Daml contracts for party-scoped bid visibility and atomic reveal.

## Why Canton

The FHE path uses CoFHE ciphertext bids and a manager-decrypt-and-publish reveal. Canton does not use bid encryption here. Instead, Daml controls which parties can read each contract:

- **Before close** — bidders can read only their own active bid as their ledger party. The auction manager can read all active bids because the manager observes every `Bid` contract. Bids are sealed from rival bidders, not from the manager.
- **After close** — `CloseAndReveal` consumes the auction and active bids and creates an `AuctionResult` in one transaction. The manager and eligible bidders can read the winner and winning amount; losing prices are not in the result. Archival is not erasure.
- **Evidence and scope** — the [visibility replay](../daml/README.md#visibility-evidence-manual) compares party-scoped reads on the Daml reference ledger and a fresh Canton sandbox. The public field note [Sealed from whom?](https://dev.to/papajams/sealed-from-whom-what-each-party-can-see-in-a-canton-procurement-auction-442b) summarizes the finding. It does not establish what separate web users, logs, or participant operators can see.

## Architecture

```
POST /api/vendor/sealed-bid/rounds  { backend: "canton" }
     |
     v
SealedBidService (dispatcher, src/backend/services/blockchain/)
     |
     v
CantonSealedBidBackend (sealed-bid/CantonSealedBidBackend.ts)
     |
     v
CantonLedgerClient (canton/CantonLedgerClient.ts)  ---HTTP--->  Daml JSON API v2
                                                                       |
                                                                       v
                                                                Canton participant
                                                                (SealedBidAuction / Bid /
                                                                 AuctionResult templates)
```

The client speaks both JSON Ledger API v1 (local/Hetzner sandbox) and v2 (Canton DevNet / shared participants). v2 is selected automatically when a `CANTON_BEARER_TOKEN` or OIDC config is provided.

Every lifecycle step (create, submit, withdraw, close, reveal, cancel) also fires `AuditLogService.logEvent` so the CRE run ledger has a hash-signed evidence record.

**Reverse states.** `POST /api/vendor/sealed-bid/rounds/:roundId/withdraw` (`{ bidder }`) exercises the `Bid` contract's own `Withdraw` choice as the bidder party while the round is open — works on the deployed `daml-0.0.2`. `POST .../rounds/:roundId/cancel` exercises `SealedBidAuction.Cancel` (DAR v0.0.3+, gated on `CANTON_TEMPLATE_CANCELLED`; without it the backend answers "not supported by the configured DAR"): listed bids are consumed silently, an escrowed deposit returns to the manager, and an `AuctionCancelled` marker is emitted in one transaction. Both are write routes behind `sealedBidWriteAuth` and emit CRE `bid_withdrawn` / `round_cancelled` events for agent-governed rounds.

**Public verification.** `GET .../rounds/:roundId/verify` (public, read-only) returns the outcome, `ledgerRefs` (auction / result / cancelled contract ids), `settledAssetCid`, and — for agent-governed rounds — the CRE governance timeline. The `/verify?round=<id>` page recomputes each event hash in the browser (`src/frontend/src/lib/cre-hash.ts`, parity-tested against the backend in `tests/unit/CreHashParity.test.ts`) and spells out the limits: Canton contracts are private to their parties, and the event trail is not yet chained or anchored externally.

**Live updates.** `GET /api/vendor/sealed-bid/stream[?roundId=]` is a public SSE stream emitting `sealedbid:round` with exactly `{ roundId, change, status, at }` — never amounts, bidder identity, proposals, or the winner; clients refetch through the normal API. Caps: 200 connections total, 5 per client (keyed on the leftmost `X-Forwarded-For`, since requests arrive via the Vercel `/api` rewrite). Published from the `SealedBidService` dispatcher, so every backend emits.

**Mandate linkage.** `POST .../rounds` accepts an optional `mandateId` (requires a signed-in workspace). The mandate is validated before any ledger write — active status, `settlement.allowedAssets`, an asset budget, and remaining authorized amount (6-decimal base units, asset key = `settlementAssetTag ?? "USDC"`). `SealedBidMandateLedger` then records a workspace CRE run with a `capital_attribution` artifact (intent `sealed-bid:<roundId>`): `allocated` on create → `consumed` on reveal, or `failed` with zero amounts (escrow returned) on cancel. The spend appears on the mandate statement and Spend & Outcomes with a "Public proof" link; backends that can't settle value attribute zero. Links are rebuilt from persisted runs at startup.

The read-only `GET /api/vendor/sealed-bid/capabilities` endpoint reports the effective `X-Workspace-Mode` (`sandbox` or `production`), whether Canton is configured, and whether the configured DAR exposes `PaymentDeposit`. The agent-round UI uses this response before showing or submitting a value-settlement request; Demo/Sandbox always report settlement as disabled.

`GET /api/vendor/sealed-bid/canton-identity` returns the institution pool party the SIWE-authenticated wallet bids as (`{ walletAddress, party, backendConfigured }`). It requires a wallet JWT — API-key and email sessions get `401` (email accounts can link a wallet via `POST /auth/link-wallet`, then receive a party) — and answers `503` when no `CANTON_POOL_PARTY_NAMES` pool is configured. Assignment is first-come from the pool and persisted (`CANTON_WALLET_PARTY_STORE`), so a wallet keeps the same on-ledger party across restarts; see `src/backend/canton/WalletPartyRegistry.ts`.

## Files

| Path                                                                   | Purpose                                                           |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `daml/daml/Main.daml`                                                  | Daml model — `SealedBidAuction`, `Bid`, `AuctionResult`, `PaymentDeposit`, `AuctionCancelled` (v0.0.3) |
| `daml/daml.yaml`                                                       | SDK version (**3.4.11**, LF 2.1) + project name                   |
| `daml/start-sandbox.sh`                                                | pm2 launcher on Hetzner                                           |
| `src/backend/canton/CantonLedgerClient.ts`                             | JWT + `/v1/{query,create,exercise,parties}` client                |
| `src/backend/canton/CantonPartyRegistry.ts`                            | cognivern name → Daml party mapping                               |
| `src/backend/canton/WalletPartyRegistry.ts`                            | SIWE wallet → institution pool party (persisted JSONL)            |
| `src/backend/services/blockchain/sealed-bid/CantonSealedBidBackend.ts` | Backend impl                                                      |
| `src/backend/services/blockchain/sealed-bid/SealedBidBackend.ts`       | Interface all backends satisfy                                    |
| `src/backend/services/blockchain/sealed-bid/SealedBidEventHub.ts`      | Public SSE fan-out for round lifecycle events                     |
| `src/backend/services/blockchain/sealed-bid/SealedBidMandateLedger.ts` | Round → funded-mandate spend attribution (CRE `capital_attribution`) |
| `src/backend/middleware/sealedBidAuthMiddleware.ts`                    | Per-mode write auth (sandbox open; production wallet JWT, blacklist-checked) |
| `src/frontend/src/components/verify/round-verify.tsx`                  | Public `/verify?round=` page                                      |
| `src/frontend/src/components/sealed-bid/`                              | UI: create form, round list, party viewer, backend picker         |
| `src/frontend/src/components/dashboard/dashboard.tsx`                  | Dashboard card linking agent spend governance ↔ sealed-bid       |
| `tests/integration/canton-sealed-bid.test.ts`                          | Live-sandbox privacy invariants                                   |

## UI surfaces

- **`/sealed-bid`** ("Private vendor selection") — create rounds (optionally under a funded mandate), submit and withdraw bids, close/reveal or cancel, and toggle the **Party view** (Auctioneer / Alice / Bob / Charlie) to see role-based disclosure. The list has search + status filter; round detail shows a lifecycle stepper (Bidding → Closed → Decided), relative deadlines, and inline bid-amount validation. In Sandbox anyone may act as auctioneer; in Production close/reveal requires a signed-in wallet. Party ids render without the `::namespace` suffix (`displayPartyName`). Signed-in views refresh live from the SSE stream and toast the outcome ("You won this round" / "not selected" / "cancelled"); decided or cancelled rounds get a **Share proof** link, and mandate-linked rounds show an "Under mandate" chip linking to `/spend?mandate=<id>`.
- **Canton identity card** — shown on `/sealed-bid` and on the **Canton** tab of the sign-in modal; surfaces the wallet's assigned bidding party from `canton-identity` and links into the rounds list. Signed-out visitors get a "Get a bidding identity" prompt that opens the modal on that tab; email sessions without a wallet get "Link a wallet to bid", which goes to Settings → Identities.
- **`/verify?round=<id>`** — login-free outcome proof (see Public verification above).
- **`/procure`** — public landing for the Canton procurement story. Choose **Try the sealed-bid demo** for the replay or **Open the app** for the procurement workspace.
- **`/verify?round=sandbox-replay`** (formerly `/procure/demo`, which redirects here) — a read-only walkthrough of a recorded Canton sandbox run, not a live query. Switch from Vendor A to Manager to compare **30** with **30, 20, and 40**, then select **After close** to see no active bids and the result, **Vendor B at 20**. No account, wallet, ledger writes, or funds are required. The page links to the [recorded sandbox output](../src/frontend/public/evidence/canton-visibility-44996498857.json), the [local replay instructions](../daml/README.md#local-workflow), and the published field note.
- **Settings → Identities** — email, wallet, and Canton bidding identity in one card; email accounts can link/unlink a wallet. Copy states that the identity is hosted by Cognivern, which submits bids on the user's behalf.
- **Dashboard** — "Vendor spend governance" card links day-to-day agent spend policies to confidential vendor RFPs on the same control plane.
- **Backend picker** — Canton (recommended) for structural privacy; FHE for ciphertext bids with manager-publish reveal. Helper text on the create form explains the trade-off.

## Runtime layout

**Local (Mac)** — Daml SDK at `~/.daml/`, `daml start --start-navigator=no` from `/Users/…/Dev/cognivern/daml/`. Binds `:7575` (JSON API) and `:6865` (gRPC). Auto-runs `Main:setup` — allocates Auctioneer, Alice, Bob, Charlie parties.

**Hetzner (retired Nov 28 2026)** — the legacy pm2 sandbox previously ran from `/opt/cognivern/daml/start-sandbox.sh` as `cognivern-canton`, localhost-bound. That service and its SDK/project copies have been retired; do not assume they exist. Any replacement should be deployed from the current repo as a clean, non-interactive artifact rather than by resurrecting this layout.

**Canton DevNet** — the required final-submission target. S3 runs on a new
participant, `hackcanton-devnet-3` (same `hackcanton-01` JSON/gRPC hostnames,
Ledger API 3.5.19), with per-team tenant namespaces. The current DAR
(`d62e13ab174d8da690a44c6dd354a223f8c70e43a0ac7e17b8385bfd8b291fad` —
rebuilt Oct 6 byte-identical) is uploaded and REGISTERED, demo parties are
`e6c5f9fc-{auctioner,alice,bob,charlie}` (namespace `e6c5f9fc-`), and the
authenticated Daml user is `e6c5f9fc-98ed-491f-b228-00cf931a05cc` (same
Keycloak account as S2). S2 used `-cognivern`-suffixed parties under
namespace `122003aa…`; those do not exist on the S3 participant.

## Demo state on boot

`Main:setup` seeds three auctions in distinct lifecycle stages on every sandbox start, so visitors and the demo video land on a state that shows the full flow at a glance:

| roundId               | Description                          | Status                     | Notes                                                                   |
| --------------------- | ------------------------------------ | -------------------------- | ----------------------------------------------------------------------- |
| `demo-round-open`     | Q1 penetration testing engagement    | open, 2 of 3 bids in       | invites the visitor to submit the third bid + toggle the party view     |
| `demo-round-closed`   | Q3 cloud-hosting RFP — 3-year commit | open on ledger, 3 bids in  | visitor drives Close → Reveal to watch the atomic reveal                |
| `demo-round-revealed` | Legal counsel retainer 2026          | revealed (Bob won @ $185k) | shows the completed lifecycle; losing prices are not in the result |

Because the ledger is in-memory, restart guarantees a clean known state rather than accumulating cruft — a feature, not a bug, for hackathon-window demos.

**Demo freshness check:** the seeded deadlines are relative to process boot. Before recording or submitting, restart the ledger/backend or create a fresh round, then confirm the public API shows future deadlines and a Canton backend:

```bash
curl -sf https://api.cognivern.persidian.com/api/vendor/sealed-bid/rounds \
  | jq '.data[] | {roundId, backend, status, deadline, bidCount}'
```

If the displayed deadlines are in the past, the open demo round can no longer accept bids even though it still lists as `open`.

## Hydration on cognivern-backend startup

`CantonSealedBidBackend` runs `hydrateFromLedger()` once on construction. It queries all `SealedBidAuction` and `AuctionResult` contracts as the demo manager party (`Auctioneer`) and registers them in the off-ledger `rounds` Map, so any pre-seeded auctions become addressable through cognivern's public API without a manual re-index. Every public method awaits `this.ready` before touching the Map.

The `SealedBidService` dispatcher's `resolveBackend(roundId)` falls back to probing every backend on cache miss, memoizing the result. This makes hydrated rounds addressable through `submitBid` / `closeRound` / `revealWinner` too — not just `getRound`.

Startup log to confirm: `SealedBid[canton]: hydrated N open + M revealed round(s) from ledger`.

## Historical production state — DevNet S3 tenant live (Oct 6 2026, paused Nov 28)

Production previously pointed at the S3 DevNet tenant (`hackcanton-devnet-3`, v2 + OIDC).
Proof round `0x1cb3282e…` (Oct 6): create → 3 bids → close → atomic reveal,
winner `e6c5f9fc-alice`, value settled atomically — artifact
`.artifacts/canton-devnet-proof-2026-10-06T15-48-38-758Z.json`. This state is
historical: the shared DevNet health endpoints returned `503 no healthy upstream`
on Nov 28, the public rounds endpoint no longer shows the proof round, and the
backend is intentionally paused with Canton unregistered.

> **dotenv gotcha (bit us Oct 6):** dotenv parses `KEY=#…` as an empty
> string — `#daml:Main:*` template refs MUST be quoted in env files
> (`KEY="#daml:Main:*"`), or the backend boots with Canton silently
> disabled. `.env.example` carries quoted forms; keep them quoted.

Prior history (Aug 25 2026 sandbox fallback) is preserved below for the
revert path.

> **Update (Oct 5 2026):** the shared node answers again (`livez` 200 from
> Hetzner and local) but moved to per-team tenant namespaces for S3 — S2
> credentials authenticate yet get `invalid token` on ledger calls. The
> Hetzner sandbox stays the live fallback until S3-season tenant access
> (Console SSO + wallet onboarding) is completed; then follow the revert
> path below. Submission tracking:
> [`history/HACKATHON_SUBMISSION_HACKCANTON_S3.md`](./history/HACKATHON_SUBMISSION_HACKCANTON_S3.md).

**The live list being empty was a dead-ledger issue, not a mis-config.** `CANTON_FEATURED_ROUNDS` was already set on the Hetzner box (three DevNet round ids), but the backend logs `SealedBid[canton]: hydrate from ledger failed — pre-seeded rounds will not appear until first HTTP request retries: fetch failed` on **every boot since Aug 21**, and the round list stays empty. The shared DevNet JSON endpoint (`ledger-api-json.participant.hackcanton-01.devnet.naas.noders.services:443`) resolves but resets TCP (`Connection reset by peer`, TLS write errors) from the box and from any laptop. The featured filter only narrows whatever the backend has hydrated; it cannot conjure rounds from an unreachable ledger.

**Fallback — restored the Hetzner sandbox** (chosen instead of waiting on the DevNet team):

1. **The Daml SDK was missing on the box** (`/home/deploy/.daml/bin` absent) — that is why `cognivern-canton` was not running. Installed **SDK 2.10.4** under `/home/deploy/.daml/` (Java 17 present, ~12G free, network fine), then rebuilt the DAR: `daml build` → package `daml-0.0.1-b0b4084a792687fe394df79f5e1c1ea31d316f78a68e605b93c481c2879c5128` (stable id).
2. **Sandbox relaunched via pm2**: `pm2 start /opt/cognivern/daml/start-sandbox.sh --name cognivern-canton --interpreter bash`. JSON API is **UP on `http://127.0.0.1:7575`** (`/readyz` 200, `Main:setup` ran) and seeds `demo-round-open/closed/revealed` (the table above).
3. **Env cutover — APPLIED Aug 25 2026** (`/opt/cognivern/shared/.env`, backup at `.env.bak-20260825` — OIDC/bearer/`CANTON_DEMO_PARTY_IDS` commented out so the client runs in v1 mode and the party registry hydrates via `listParties`):

```env
CANTON_JSON_API_URL=http://127.0.0.1:7575
CANTON_LEDGER_ID=sandbox
CANTON_JWT_SECRET=
# unset the OIDC_* / BEARER vars (removes v2 mode)
CANTON_TEMPLATE_AUCTION=b0b4084a792687fe394df79f5e1c1ea31d316f78a68e605b93c481c2879c5128:Main:SealedBidAuction
CANTON_TEMPLATE_BID=b0b4084a792687fe394df79f5e1c1ea31d316f78a68e605b93c481c2879c5128:Main:Bid
CANTON_TEMPLATE_RESULT=b0b4084a792687fe394df79f5e1c1ea31d316f78a68e605b93c481c2879c5128:Main:AuctionResult
CANTON_TEMPLATE_DEPOSIT=            # unset — the box DAR (v0.0.1) has NO PaymentDeposit template; settlement is disabled
CANTON_DEMO_MANAGER_NAME=Auctioneer
CANTON_DEMO_BIDDER_NAMES=Alice,Bob,Charlie
CANTON_FEATURED_ROUNDS=demo-round-open,demo-round-closed,demo-round-revealed
```

   Applied with `pm2 restart cognivern-backend --update-env`. Verified:

```bash
curl -sf https://api.cognivern.persidian.com/api/vendor/sealed-bid/rounds | jq '.data[] | {roundId, backend, status}'
# => demo-round-open / demo-round-closed / demo-round-revealed, all backend="canton"
```

   Boot log confirms: `Canton: JSON Ledger client bound to http://127.0.0.1:7575 (mode=v1)` and `SealedBid[canton]: hydrated 2 open + 1 revealed round(s) from ledger`.

4. **Revert path:** when the DevNet node (or a next-season node) is reachable again, restore the `.env.example` DevNet values, `pm2 restart cognivern-backend --update-env`, and re-run `pnpm canton:proof` against the live API.

**Settlement note for the sandbox fallback:** the box's Daml project is the older **v0.0.1-era** build (`version 0.0.1`, `sdk-version 2.10.4`) — it has no `PaymentDeposit` template. The agent-round UI therefore omits settlement in Demo/Sandbox, while Production requests that ask for settlement are rejected with a clear capability error until the settlement DAR is deployed. The settlement DAR (`daml-0.0.2`, package `d62e13ab…`, repo `daml.yaml` SDK 3.4.11) was uploaded to DevNet but never synced to the box; syncing it (runbook: Daml model change) is what restores settlement on the sandbox.

## Environment variables

All optional — omit `CANTON_JSON_API_URL` and the backend simply isn't registered, and cognivern behaves as it did pre-Canton.

### Local / Hetzner sandbox

```env
CANTON_JSON_API_URL=http://127.0.0.1:7575
CANTON_APPLICATION_ID=cognivern
CANTON_LEDGER_ID=sandbox
CANTON_JWT_SECRET=                    # empty for sandbox (HS256 with empty secret)
CANTON_TEMPLATE_AUCTION=<pkgId>:Main:SealedBidAuction
CANTON_TEMPLATE_BID=<pkgId>:Main:Bid
CANTON_TEMPLATE_RESULT=<pkgId>:Main:AuctionResult
CANTON_TEMPLATE_DEPOSIT=<pkgId>:Main:PaymentDeposit  # optional; omit to disable value settlement on older DARs
CANTON_FEATURED_ROUNDS=demo-round-open,demo-round-closed,demo-round-revealed  # curated list; omit = every hydrated round
```

The `<pkgId>` is the deterministic hash of the compiled `.dar`. Rebuild changes it; `daml damlc inspect-dar daml/.daml/dist/daml-0.0.1.dar` prints the current value.

### Canton DevNet (final submission)

Use the values in `.env.example`. The DevNet JSON Ledger API v2 accepts package-name references (`#daml:Main:*`) for commands and queries, so the template env vars use that form rather than the raw package hash:

```env
CANTON_JSON_API_URL=https://ledger-api-json.participant.hackcanton-01.devnet.naas.noders.services:443
CANTON_LEDGER_ID=hackcanton-01
CANTON_LEDGER_USER_ID=e6c5f9fc-98ed-491f-b228-00cf931a05cc
CANTON_APPLICATION_ID=cognivern
CANTON_BEARER_TOKEN=<or use OIDC below>
CANTON_OIDC_TOKEN_URL=https://keycloak.naas.noders.services/realms/noders-appsfactory/protocol/openid-connect/token
CANTON_OIDC_CLIENT_ID=web-app-ui-hackcanton-01-devnet
CANTON_OIDC_USERNAME=<keycloak-username>
CANTON_OIDC_PASSWORD=<keycloak-password>
CANTON_OIDC_AUDIENCE=https://hackcanton-01.devnet.naas.noders.services
CANTON_OIDC_SCOPE=openid daml_ledger_api offline_access
CANTON_TEMPLATE_AUCTION="#daml:Main:SealedBidAuction"
CANTON_TEMPLATE_BID="#daml:Main:Bid"
CANTON_TEMPLATE_RESULT="#daml:Main:AuctionResult"
CANTON_TEMPLATE_DEPOSIT="#daml:Main:PaymentDeposit"  # required for agent-governed value settlement
CANTON_DEMO_MANAGER_NAME=auctioner-cognivern
CANTON_DEMO_BIDDER_NAMES=alice-cognivern,bob-cognivern,charlie-cognivern
CANTON_DEMO_PARTY_IDS=auctioner-cognivern=auctioner-cognivern::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668,alice-cognivern=alice-cognivern::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668,bob-cognivern=bob-cognivern::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668,charlie-cognivern=charlie-cognivern::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668
```

`CANTON_DEMO_PARTY_IDS` is required on shared DevNet nodes because the authenticated user typically lacks rights to list or allocate parties.

## Value settlement — live on DevNet

`CloseAndReveal` settles **value**, not just an informational record. A
`PaymentDeposit` template (bearer instrument pattern — issuer is sole signatory,
`owner` tracks the current holder) is escrowed before the auction opens and
atomically transferred to the winner inside the same `CloseAndReveal`
transaction that archives losing bids and emits the `AuctionResult`. The
`AuctionResult` carries a `settledAsset` reference to the new deposit —
on-ledger proof that value moved.

**Status:** The updated DAR (`daml-0.0.2.dar`, package
`d62e13ab174d8da690a44c6dd354a223f8c70e43a0ac7e17b8385bfd8b291fad`) is uploaded
to the shared DevNet participant. `pnpm canton:proof` against the production
backend produces `valueSettledAtomically: true` with an on-ledger
`settledAssetCid` (see `.artifacts/canton-devnet-proof-latest.json`).
`SettlementProof.daml` passes all 9 assertions on the IDE ledger. The backend is
backward-compatible — it sends `settlementAsset = null` when no deposit is
escrowed, so the old DAR accepts non-settlement round creation without error.

The deposit is a synthetic bearer instrument (`Decimal` amount + `assetTag`).
The atomicity pattern is asset-agnostic, but a real CIP-0056 token is **not**
a one-line swap: the token DAR must be installed on the participant, added as
a `daml.yaml` dependency (new package ID → re-upload), and `CloseAndReveal`
must exercise `TransferFactory_Transfer` on the registry's factory contract.
**Atomicity risk to verify first:** CIP-0056 transfers can be two-step (the
receiver must `Accept` a `TransferInstruction`), which would break the
single-transaction atomicity claim. Candidate tokens: CBTC (BitSafe, DevNet
faucet available), cETH (OnRails, manual faucet). Deferred — the synthetic
deposit proves the pattern end-to-end.

**Demo rails (PixelPlex):** Console Wallet signs `SubmitBid`/`CloseAndReveal`
as a real party; CC View shows the atomic reveal; CC Tag gives human-readable
party names.

---

## HackCanton S2 DevNet Node Materials

Source: https://hackathon.appsfactory.cc/season-2#materials (section "Hackathon DevNet node materials")

### DevNet endpoints

| Resource                         | URL / Endpoint                                                                                  |
| -------------------------------- | ----------------------------------------------------------------------------------------------- |
| Wallet UI                        | `https://wallet.validator.hackcanton-01.devnet.naas.noders.services`                            |
| CNS (Canton Name Service)        | `https://cns.validator.hackcanton-01.devnet.naas.noders.services`                               |
| gRPC Ledger API (port 5001)      | `ledger-api-grpc.participant.hackcanton-01.devnet.naas.noders.services:443`                     |
| **JSON Ledger API (port 7575)**  | `https://ledger-api-json.participant.hackcanton-01.devnet.naas.noders.services:443`             |
| Validator / Scan API (port 5003) | `https://validator-api-http.validator.hackcanton-01.devnet.naas.noders.services:443`            |
| Logs / Grafana                   | `https://grafana.participant.hackcanton-01.devnet.naas.noders.services`                         |
| Audience (for JWT)               | `https://hackcanton-01.devnet.naas.noders.services`                                             |
| OIDC token URL                   | `https://keycloak.naas.noders.services/realms/noders-appsfactory/protocol/openid-connect/token` |

### Authentication

Use a password grant against the NODERS Keycloak realm. The client is pre-configured for the hackathon:

```bash
curl -sS 'https://keycloak.naas.noders.services/realms/noders-appsfactory/protocol/openid-connect/token' \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data-urlencode 'grant_type=password' \
  --data-urlencode 'client_id=web-app-ui-hackcanton-01-devnet' \
  --data-urlencode 'username=<YOUR_APPSFACTORY_EMAIL>' \
  --data-urlencode 'password=<YOUR_APPSFACTORY_PASSWORD>' \
  --data-urlencode 'scope=openid daml_ledger_api offline_access'
```

The response contains an `access_token`. Use it as a `Bearer` token on all JSON Ledger API requests.

### Completed DevNet setup

| Step                   | Status                                                             | Value                                                                                                                                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DAR uploaded           | Done                                                               | package `d62e13ab174d…` (LF 2.1, upgrades `51789b5390cb…`; built with a Daml 3.x SDK). Note: the repo's `daml.yaml` now pins the installed **3.4.11** (LF 2.1); a rebuild produces a new package id.                                               |
| Package ID             | `d62e13ab174d8da690a44c6dd354a223f8c70e43a0ac7e17b8385bfd8b291fad` |
| Parties allocated      | Done                                                               | `auctioner-cognivern::122003aa…`, `alice-cognivern::122003aa…`, `bob-cognivern::122003aa…`, `charlie-cognivern::122003aa…`                                                                                                                         |
| Wallet onboarding      | Done                                                               | Daml user ID: `e6c5f9fc-98ed-491f-b228-00cf931a05cc`                                                                                                                                                                                               |
| `actAs` rights granted | Done                                                               | Rights assigned to user `e6c5f9fc-98ed-491f-b228-00cf931a05cc` for all four parties                                                                                                                                                                |
| v2 client migration    | Done                                                               | `src/backend/canton/CantonLedgerClient.ts` supports v1 sandbox and v2 DevNet                                                                                                                                                                       |
| Backend DevNet proof   | Done                                                               | Local backend wired to DevNet passed `canton-devnet-proof.ts`: roundId `0x58012d8c…`                                                                                                                                                               |
| Production cutover     | Done                                                               | Hetzner backend env updated with DevNet JSON API v2 config; `pnpm deploy:hetzner` deployed `cognivern-backend`. `pnpm canton:proof` passed against `https://api.cognivern.persidian.com`. Demo video re-recorded against the DevNet-backed live UI |

### Allocated parties

```text
auctioner-cognivern::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668
alice-cognivern::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668
bob-cognivern::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668
charlie-cognivern::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668
```

### Authenticated Daml user ID

The wallet onboarding created the Daml user for the Keycloak account. The user ID is the Keycloak `sub` UUID, not the login email:

```text
e6c5f9fc-98ed-491f-b228-00cf931a05cc
```

### Bootstrap script

If you ever need to re-upload to a fresh participant with admin credentials:

```bash
pnpm tsx tooling/tooling/scripts/hack/bootstrap-devnet.ts
```

This uploads the DAR, records the new package ID, allocates the demo parties, and writes `.artifacts/devnet-bootstrap.json`.

---

## Runbook — Daml model change (paused; needs rebuild-first revision)

> The Hetzner deployment path referenced below was retired on Nov 28 2026. Do not rsync into it or restart `cognivern-canton` until a replacement deployment has been deliberately rebuilt and this runbook revised.

1. Edit `daml/daml/Main.daml`
2. `cd daml && daml build` — verifies compilation
3. Local test: `daml damlc inspect-dar .daml/dist/daml-0.0.1.dar | grep -oE "daml-0\.0\.1-[a-f0-9]{60,}" | head -1` — copy the new pkgId
4. Update `tests/integration/canton-sealed-bid.test.ts` (`const PKG = ...`) and run `pnpm exec vitest run tests/integration/canton-sealed-bid.test.ts`
5. Deploy to Hetzner:
   ```bash
   rsync -azP --delete daml/ snel-bot:/opt/cognivern/daml/ --exclude .daml --exclude log
   ssh snel-bot 'cd /opt/cognivern/daml && daml build'
   ```
6. Update env vars: `ssh snel-bot 'sed -i "s/<oldPkg>/<newPkg>/g" /opt/cognivern/shared/.env'` (backs up automatically via `sed -i.bak`)
7. Restart both processes: `ssh snel-bot 'pm2 restart cognivern-canton && pm2 restart cognivern-backend --update-env'`
8. Health check: `curl -sf http://api.cognivern.persidian.com/api/vendor/sealed-bid/rounds -H "x-api-key: ..."`

## Runbook — sandbox restart (historical; service retired)

The retired sandbox used an in-memory ledger, so restarting `cognivern-canton` wiped on-chain state. `Main:setup` re-populated the four demo parties plus the three seeded auctions on each boot, so the demo state was always fresh — but any prod-created rounds' contract IDs became stale.

For a longer-lived deployment, swap `daml start` for a Canton participant configured with PostgreSQL persistence. See the Daml Canton docs on production configuration.

## Test coverage

Two suites cover the sealed-bid backends:

- **Vitest integration** — `tests/integration/canton-sealed-bid.test.ts` boots against a live sandbox on `localhost:7575` and asserts four invariants end-to-end against the Daml JSON Ledger API:
  - **(1) Atomic settlement + winner→winningProposal pass-through** — `create → SubmitBid × 3 → close → CloseAndReveal` picks the right winner, archives every losing `Bid` on-ledger, and the post-reveal ledger read returns zero active `Bid` contracts and exactly one `AuctionResult` whose `winningProposal` field equals the winning bid's `proposalHash` (a literal-value canary that locks the `CloseAndReveal` winner→winningProposal mapping against future Daml refactors).
  - **(2) FHE Option B invariants** — the FHE backend now uses the manager-decrypt-and-publish flow; tests assert the decryption proof requirement and the identity-gated `publishWinner` path on the contract.
  - **(3) Per-round visibility** — each individual bidder sees exactly their own bid for a round (matched by `payload.bidder === partyId`, not just count); manager sees all three.
  - **(4) Cross-leakage guard** — querying the `Bid` template as any individual bidder, at ledger-wide scope, returns only contracts where that bidder is the signatory.
    Round-table queries flow through a single describe-scoped `findRoundOn<T extends { roundId: string }>` helper so a Daml model change that drops `roundId` from a payload fails the file at typecheck. `expect.soft()` propagates per-bidder failures to teardown instead of truncating at the first failing assertion. Auto-skips when the sandbox isn't reachable so it's safe in the default suite.
- **TestSprite CLI** — `.testsprite/tests/sealed_bid_canton_backend.py` runs against the prod URL: full lifecycle with atomic reveal, `backend` field discoverability, reveal-before-close rejection, unknown-bidder rejection. Sits alongside `sealed_bid_endpoints.py` which covers the FHE path.

## Runbook — DevNet cutover (HackCanton S2 shared node)

The team used the shared HackCanton S2 DevNet node. The DAR was uploaded and parties were allocated by a NODERS helper; wallet onboarding created the authenticated Daml user. The remaining steps are:

1. **Build the DAR** with Daml SDK 3.x (LF 2.1):
   ```bash
   cd daml && daml build
   ```
2. **Upload** `daml/.daml/dist/daml-0.0.1.dar` to the participant. If you have admin rights:
   ```bash
   pnpm tsx tooling/tooling/scripts/hack/bootstrap-devnet.ts
   ```
   Otherwise send the `.dar` to a node admin and ask them to upload it + allocate the demo parties.
3. **Onboard the wallet user** at `https://wallet.validator.hackcanton-01.devnet.naas.noders.services` (Log In with OAuth2). The Daml user ID is the Keycloak `sub` UUID shown after login (e.g. `e6c5f9fc-98ed-491f-b228-00cf931a05cc`).
4. **Grant `actAs` rights** for that user ID to the four demo parties.
5. **Set the production env** from `.env.example` (DevNet section) and redeploy. The JSON Ledger API v2 client is selected automatically when `CANTON_BEARER_TOKEN` or OIDC config is present.
6. **Run the proof** against the live product:
   ```bash
   COGNIVERN_URL=https://api.cognivern.persidian.com \
   COGNIVERN_API_KEY=<your-api-key> \
   CANTON_PROOF_MANAGER=auctioner-cognivern \
   CANTON_PROOF_BIDDERS=alice-cognivern,bob-cognivern,charlie-cognivern \
   CANTON_DEVNET_PARTICIPANT='https://ledger-api-json.participant.hackcanton-01.devnet.naas.noders.services:443' \
   CANTON_DEVNET_PACKAGE_ID='d62e13ab174d8da690a44c6dd354a223f8c70e43a0ac7e17b8385bfd8b291fad' \
   CANTON_TEMPLATE_AUCTION='#daml:Main:SealedBidAuction' \
   CANTON_TEMPLATE_BID='#daml:Main:Bid' \
   CANTON_TEMPLATE_RESULT='#daml:Main:AuctionResult' \
   pnpm canton:proof
   ```

The cognivern backend code is participant-agnostic — swapping from sandbox to DevNet is an env change, not a code change.

### DevNet evidence checklist (for any submission)

Capture these so the deployment requirement is undeniable:

- DevNet participant / validator identifier and JSON API base URL used by the submitted backend.
- Uploaded DAR package ID and the four template IDs configured in production.
- One fresh DevNet lifecycle trace: `SealedBidAuction` create contract ID, three `Bid` contract IDs, `CloseAndReveal` exercise transaction, and resulting `AuctionResult` contract ID.
- A public product URL exercising the DevNet-backed API, plus a screenshot or clip showing create → bid privacy view → reveal.
- A fresh API response with non-expired deadlines or a newly-created round for the demo path.

## Next model work (post-S3)

Scoped after the S3 judges' feedback (no in-season Daml change; EVM rather
than Canton identity — see `history/HACKATHON_SUBMISSION_HACKCANTON_S3.md` →
Retrospective). Items 1–2 ship together as one DAR bump; item 4 is a separate
backend+frontend workstream gated on a participant-capability check.

> **Status (Oct 21 2026):** items 1–2 are implemented in `daml-0.0.3`
> (`Cancel` choice + `AuctionCancelled` marker + `earlyCloseAllowed` flag)
> and wired end-to-end (`POST /rounds/:id/cancel`, `cancelled` round status,
> CRE `round_cancelled` event, UI cancel affordance). Enabling it on DevNet
> requires uploading `daml-0.0.3.dar` to the participant first, then setting
> `CANTON_TEMPLATE_CANCELLED="#daml:Main:AuctionCancelled"` — the backend
> reports cancel as unsupported while it is unset, so the code is safe to
> deploy before the DAR lands. Package id: `e2e10c5f…50a4`.
>
> **Activation runbook (DAR upload pending):** the built artifact is
> `.artifacts/daml-0.0.3.dar` (463,508 bytes, SHA-256
> `741aa74667a0e7dcce410b874d78abd8b02586ad480dc840ffa83316f7caa1b4` —
> share the checksum if the console or NODERS asks). Steps:
>
> 1. Upload the DAR via the NaaS Console (manual — our service user gets
>    403 on `/v2/dars`). Confirm on the participant:
>    `GET /v2/packages` lists a package id starting `e2e10c5f`.
> 2. On the Hetzner box, add to `/opt/cognivern/shared/.env`:
>    `CANTON_TEMPLATE_CANCELLED="#daml:Main:AuctionCancelled"`, then
>    `pm2 restart cognivern-backend --update-env`.
> 3. Reseed the three featured demo rounds (they will be created on the
>    v0.0.3 model, so `earlyCloseAllowed` is demonstrable) and update
>    `CANTON_FEATURED_ROUNDS` to the new round ids.
>
> Old v0.0.2 rounds stay archived-or-open on the ledger — they are
> unreachable via `Cancel` but are filtered out of the demo list by
> `CANTON_FEATURED_ROUNDS` anyway.
>
> **Item 4 capability check (measured, Oct 21):** the S3 participant runs
> Canton **3.6.1**. `POST /v2/interactive-submission/prepare` exists and
> accepts the request shape (400 on missing fields = route live);
> `POST /v2/parties/external/allocate` exists but returns **403
> PERMISSION_DENIED** for our service user — external-party allocation is
> rights-gated on the shared tenant. Path A needs a NODERS topology-rights
> grant; Path B (tenant wallet login + `actAs` on the user's own party) is
> the practical fallback.

### 1. `Cancel` / `AuctionCancelled` — archive path for undecided rounds

Today `CloseAndReveal` asserts `bidCids` non-empty, so a round with zero bids —
or bids the manager never acts on — can never be archived. Live-ledger probe
rounds persist forever (the ops cost `AGENTS.md` warns about). Sketch:

```daml
choice Cancel : ContractId AuctionCancelled
  with
    bidCids : [ContractId Bid]
  controller manager
  do
    bids <- mapA fetch bidCids
    assertMsg "cancel only consumes this round's bids"
      (all (\b -> b.roundId == roundId && b.manager == manager) bids)
    mapA_ (`exercise` Consume) bidCids
    now <- getTime
    settledCid <- case settlementAsset of
      Some depositCid -> do
        c <- exercise depositCid Transfer with recipient = manager
        pure (Some c)
      None -> pure None
    create AuctionCancelled with
      manager, eligibleBidders, roundId,
      cancelledAt = now, settledAsset = settledCid
```

Properties:

- Same silent-consume privacy as `CloseAndReveal` — consumed bids are never
  disclosed to non-observers.
- The escrowed deposit returns to the manager atomically — no stuck-funds state.
- `AuctionCancelled` (new template: signatory `manager`, observers
  `eligibleBidders`; `roundId`, `cancelledAt`, `settledAsset`) gives bidders a
  visible terminal state — the "way out" every create needs.
- `bidCids` is caller-supplied (as in `CloseAndReveal`); the ledger can't prove
  emptiness, and doesn't need to — the manager is the only party harmed by an
  early cancel, and bidders see the cancellation event.

Backend touchpoints: `SealedBidBackend` gains `cancelRound`; the Canton backend
exercises `Cancel` and hydrates `AuctionCancelled`; a
`POST /rounds/:id/cancel` route behind `sealedBidWriteAuth`; the UI gets a
cancel affordance plus a `Cancelled` status; `AuditLogService.logEvent` for CRE.

### 2. On-ledger close deadline (hardening flag)

`SubmitBid` already asserts `now < deadline` on-ledger, but `CloseAndReveal`
does not assert `now >= deadline` — early close is enforced only by app-layer
policy. Add `earlyCloseAllowed : Bool` to `SealedBidAuction` and assert
`earlyCloseAllowed || now >= deadline` in `CloseAndReveal`. Production rounds
default to `False`, making "the deadline is enforced by the ledger" a provable
claim rather than a procedural one; sandbox demos keep early close.

### 3. Real CIP-0056 settlement (stretch)

Swap `PaymentDeposit` for a real tokenized holding (CBTC/BitSafe is the named
DevNet candidate). The `Transfer`-choice shape is preserved, so `CloseAndReveal`
and `Cancel` are unchanged at the call-site level — only the asset template and
its acquisition/funding flow change.

### 4. Canton-native bidder identity — external-party signing

Today the backend user holds `actAs` on every party (custodial), and SIWE
wallets map onto pool parties — EVM identity in front of Canton execution.

- **Path A — external party + interactive submission (target).** The client
  generates an Ed25519 keypair; `allocateExternalParty` registers a party under
  the user's own fingerprint on the participant. Bidding becomes a three-step
  flow: backend prepares the unsigned `SubmitBid` exercise → the user's key
  signs the transaction → backend submits via interactive submission.
  `CantonLedgerClient` gains `prepareSubmission`/`submitExternal` alongside the
  current `actAs` create/exercise. Bids become non-custodial — "your wallet is
  your Canton party" is literally true.
- **Path B — tenant wallet login (fallback).** Sign in via the NaaS validator
  wallet (Keycloak-federated, `wallet.validator.hackcanton-01…`) and grant the
  service user `actAs` on the user's *own* allocated party. Same custody model
  as today, but the identity presented is a Canton wallet — satisfies the
  feedback with far less build.
- **Dependency:** external parties require the participant to accept
  external-party topology — confirm NaaS DevNet support before committing to
  Path A; Path B is the fallback.
- **Model impact: none.** `SubmitBid` is already `controller bidder` — the
  model was non-custodial by design; only the deployment is custodial.
  `WalletPartyRegistry` evolves from pool-allocator to a registry of user-owned
  parties; the pool remains the sandbox/demo path.
- **Migration:** keep package name `daml` (AGENTS.md) so `#daml:Main:…` refs
  survive; bump `daml.yaml`, re-upload the DAR, update `const PKG` in
  `tests/integration/canton-sealed-bid.test.ts`.
