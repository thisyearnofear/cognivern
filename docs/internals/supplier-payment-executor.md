# Supplier payment executor (Gate 2)

Backend-only executor for a signed supplier-payment authorization, living in
`src/backend/services/telegraph/`:

- `SupplierPaymentAuthorization.ts` — shared strict-envelope schema, Ed25519
  signature verification over `canonicalJson(body)`, and the full evidence
  review. Two purposes, deliberately domain-separated:
  - `cognivern.supplier-payment-rehearsal.v1` (`reviewSupplierPayment`) can
    never move funds — it is the Gate 1 offline rehearsal schema only.
  - `cognivern.supplier-payment-devnet.v1` (`reviewSupplierDevnetPayment`) is
    the only schema the executor accepts; identical fixed devnet terms
    (cluster `devnet`, mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`,
    `10000` base units = 0.01 USDC).
- `SupplierPaymentStore.ts` — durable `supplier_payment_claims` table in the
  same SQLite database as `FundedMandateService`. Schema is created only by
  `initSupplierPaymentClaims(db)` in tests/explicit construction — it is NOT
  wired into `src/backend/db/index.ts` migrations, so dev/prod databases are
  untouched. Single-use claims: `PRIMARY KEY (workspace_id, intent_id)` plus
  `UNIQUE (workspace_id, mandate_id, report_hash, case_id)` and
  `UNIQUE (signature)`; the mandate is dedicated — any prior claim
  exhausts the durable 0.01 ceiling, and mandate allocations above
  10000 base units are refused; `finalizeClaim` re-reads the identical pending
  binding and calls `FundedMandateService.consumeBudget` once inside one
  `.immediate()` transaction.
- `SupplierPaymentExecutor.ts` — `executeSupplierPayment(workspaceId,
  envelope, deps)` and `reconcileSupplierPayment(...)`.

## What is enabled / tested

- No HTTP endpoint, no API scope, no UI change. The module is exercised only
  through its exported functions.
- `SupplierPaymentRail` is an injected dependency. A real implementation now
  exists in `tooling/supplier-payment/` (see "Rail adapter" below): a
  devnet-pinned factory (`createSupplierDevnetRail`) and a local-validator
  factory (`createLocalSupplierRail`). It is a standalone tooling module —
  it is not imported by the API or the executor's server wiring, exposes no
  raw send CLI or route, and its signer loader requires an explicitly
  supplied dedicated key file. The backend never touches it by default.
- The legacy compliant-call path is untouched and cannot spend through this
  executor: the signer key is configured per-deployment for this executor
  only — the issuer's Ed25519 approval key (`config.trustedPublicKey`,
   signature verification only) is distinct from the dedicated on-chain
   payer signer, which the rail loads from its own permission-checked key
   file — and no singleton key is shared.
- Tested: happy path (execute once → confirmed → single mandate debit),
  completed replay of an identical envelope returning the stored signature
  with exhausted budget, conflicting same-intent/new-intent claims, pending
  claims surviving "re-instantiation" and never redispatching, receipt
  mismatch staying pending, reconciliation via `fetchReceipt`, and denial
  paths (rehearsal schema, wrong workspace/mandate, disabled deployment,
  unpinned payee, altered report bytes, approval-released run, unpaid
  parent) — all with zero broadcasts and zero debits.

## Rail adapter (`tooling/supplier-payment/`)

A real `SupplierPaymentRail` implementation, isolated from the API and from
`SolanaSettlementService` (which it only follows as a build pattern — no
import, no shared signer).

- `rail.ts` — `createSupplierDevnetRail` pins the official devnet endpoint,
  full genesis `EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG`, devnet USDC
  mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`, and a canonical
  workspace/mandate/case/payee scope. `createLocalSupplierRail` is the
  local-only twin: it requires a loopback-IP endpoint and a non-public-chain
  genesis, so a local validator receipt can never be substituted for devnet
  evidence. Both re-check genesis on the same RPC before every send and
  every recovery, and both reject any request that does not match the
  pinned scope, mint, amount `10000`, and expiry.
- `signer.ts` — loads a dedicated key file only: explicit path, mandatory
  expected-pubkey match (no default wallet), `lstat` on the parent dir and
  file (symlinks refused at both levels), file and dir owned by the
  calling uid (`process.getuid`), file mode 0600, parent dir 0700, read
  through a single `O_RDONLY | O_NOFOLLOW` fd, 64-byte JSON array with
  every byte 0–255. OS-level isolation (separate Unix user) is still a
  deployment requirement — file ACLs alone do not stop the backend user
  on a shared host.
- `journal.ts` — single-intent SQLite journal (`synchronous=FULL`) in a
  dedicated private on-disk path (no `:memory:`/anonymous temp for the
  devnet rail). Records an immutable deployment-binding hash in
  `journal_meta` (cluster/genesis/workspace/mandate/case/pins/payer/
  payee/mint/amount) — journals opened under a different deployment fail
  closed, as do legacy records written before the binding existed. Durable
  claim row before any signing, signature + source/dest ATAs recorded
  before broadcast, no TTL/purge, no re-sign or re-send on duplicate or
  ambiguous outcomes. Recovery only replays an *identical* binding —
  changed terms conflict. `fetchReceipt(intentId)` re-verifies genesis on
  the same RPC, checks the journal record against the immutable binding,
  recomputes the expected ATAs, then verifies the chain only.
- `receipt.ts` — `verifyTransferOnChain` builds a receipt exclusively from
  chain state: `getSignatureStatuses` confirmed/finalized (null = not
  confirmed), `getTransaction` jsonParsed `meta.err === null`,
  `signatures[0]` equals the pinned signature, the first account is the
  signer and exactly one account signed, exactly the ATA
  `createIdempotent` + `transferChecked` pair for the derived
  ATAs/mint/amount/authority on the canonical token program, source
  pre+post balance rows and a dest post row are required, no duplicate
  `accountIndex`, non-negative raw amounts, and exact −10000/+10000
  deltas. Partial or ambiguous transactions fail closed — a receipt is
  never reconstructed from the journal.
- `local-transfer.ts` — scoped `send`/`recover` entry points used by the
  proof script; every argument is the pinned deployment scope, not a
  general-purpose transfer CLI.
- `local-proof.sh` — spins up a disposable `solana-test-validator` on
  loopback (fresh temp ledger, unique ports, isolated CLI config, kills
  only its own pid after verifying the RPC genesis matches the spawned
  ledger log), creates a local 6-decimal mint, waits until the funding
  is finalized before broadcasting (fresh validators silently drop early
  transactions), dispatches a real 10000-base-unit transfer through the
  adapter, then in a fresh process recovers the receipt from the journal
  + chain and replays the identical send — asserting the same signature,
  exact balance deltas before/after/replay, and exactly one entry in the
  payee ATA signature history. Public-only proof:
  `.artifacts/supplier-local-validator-proof.json`.

  Strict flags: `--governed`, `--allow-macos`, `--scratch-dir <path>`,
  `--keep-failed-ledger`, `--help`; anything else refuses. Disk policy:
  Linux uses `--scratch-dir` / `$RUNNER_TEMP` / `/tmp` with ≥2GiB free.
  **macOS is denied by default** — an explicit opt-in requires both
  `--allow-macos` and a `--scratch-dir` that is an already-mounted,
  capacity-limited separate scratch filesystem (its own mountpoint,
  2–8GiB total, ≥2GiB free, a different device than `/` and
  `/private/tmp`, no symlinks; a shared APFS Data volume reports
  container capacity so it is refused rather than guessed). The script
  never creates, mounts, or deletes volumes — provisioning a scratch
  image is a manual, operator-only step and not documented as an
  automated path. Host `/private/tmp` and the repo filesystem must also
  have ≥12GiB free on macOS. All temp state lives in one
  `mktemp -d …/supplier-local-proof.XXXXXX` workspace under the scratch
  dir (`umask 077`, `TMPDIR` exported there); an EXIT/INT/TERM/HUP trap
  stops only the captured validator pid (bounded TERM wait, KILL if it
  refuses), then removes only that workspace — on failure with
  `--keep-failed-ledger` it keeps ONLY the ledger dir (which holds its
  own temp credentials: private, never upload) and still removes keys,
  DBs, envelopes, and CLI config. Every run writes a fixed-field
  ≤4KiB diagnostic to `.artifacts/supplier-proof-diagnostic.txt`
  (phase + exit code only — never raw logs).
- `devnet-preflight.ts` — read-only devnet check. Takes only public
  addresses; verifies genesis, then takes a single confirmed
  `getMultipleAccounts([mint, payer, payee, payerAta, payeeAta])` snapshot
  at one slot — system-owned non-executable payer/payee, parsed token
  accounts checked for owner/mint/type/state initialized/decimals/not
  frozen, absent accounts reported as known-zero vs unreadable-unknown,
  exact 10000 payer units required (over-cap is not ready). Writes
  public-only `.artifacts/supplier-devnet-preflight.json`. Latest run:
  genesis matched, mint present (Tokenkeg, 6 decimals), keys unfunded —
  `ready: false`, the manual funding gate. `ready` is a chain preflight
  only; OS signer isolation is not proven by it.
- `generate-devnet-keys.ts` — generates the durable devnet-only payer/payee
  keypairs under `~/.config/cognivern-supplier-devnet/` (dir 0700, files
  0600, atomic no-clobber, symlink refused). Public keys are recorded for
  the preflight; no seed material is ever printed, logged, or committed.

## Governed worker (`tooling/supplier-payment/`)

The worker is the non-HTTP composition of the executor — a CLI that runs
the full Gate 2 evidence review plus the rail, for deployments where the
payment actor must not be the API process.

- `worker-common.ts` — parses a fixed, service-owned JSON config file into
  `DevnetWorkerConfig` or `LocalWorkerConfig`. All trusted inputs are
  config-pinned (workspace/mandate/case, payee + subject→payee pins,
  issuer public key, report root, signer key + expected payer pubkey,
  journal path, DB path, CRE snapshot path); the request only supplies the
  signed envelope. Unknown keys are refused and network-affecting keys
  (`cluster`, `rpcUrl`, `keypair`, `env`…) are forbidden outright — pins
  live in code. Gating order is fail-closed *before* any signer, DB, or
  RPC touch: `enabled` must be explicitly `true`; the process uid must
  equal the pinned `workerUid`, must differ from `distinctBackendUid`, and
  must not be root (both pins must be positive non-root integers); the
  config file must be a real 0600 file owned by the worker or root inside
  a non-symlink 0700 parent; `reportRoot` itself must be a 0700
  worker/root-owned directory (not merely under one); every trusted file
  is a regular 0600 file; existing journal/DB paths may never be symlinks;
  and on devnet the claims/mandate DB must already exist 0600-owned.
  Parse/read/DB/RPC errors are never printed verbatim — adapter and
  storage messages can carry endpoints or secrets, so only this module's
  own `supplier worker rejected:` text reaches stderr.
- `worker.ts` — devnet-only CLI: `execute`/`reconcile`, envelope from
  `--envelope <file>` or stdin. Argument parsing is strict: unknown flags
  (including `--simulate-crash-after-send`, `--endpoint`), duplicate
  flags, missing or relative path values, and stray positionals all
  refuse. It builds the public
  `executeSupplierPayment`/`reconcileSupplierPayment` orchestration over
  `createSupplierDevnetRail` — local envelopes, local rails, and local
  signatures can never reach it. The `supplier_payment_claims` table is
  never provisioned implicitly on devnet: it must exist from an explicit
  migration before the worker runs, and the run fails closed if it does
  not. The issuer file must be a `PUBLIC KEY` PEM — a private key in that
  slot refuses before any parse.
- `local-worker.ts` — the local-harness twin over `createLocalSupplierRail`
  and `createLocalSupplierExecutor`. Same CLI shape and config gates, plus
  `--simulate-crash-after-send` (exit code 42 immediately after the rail
  returns but before finalize) — a proof hook that exists only in the
  local worker, never in `worker.ts`.
- `governed-seed.ts` — seeds a disposable SQLite DB (real
  `SupplierPaymentStore`/`FundedMandateService` schema + `funded_mandates`
  row), a CRE JSONL snapshot via `JsonlCreRunPersistence`, a report tree,
  an ephemeral Ed25519 issuer, and the `worker-config.json` used by the
  proof. Test/proof fixture only.
- `signer-check.ts` — thin CLI over `loadDedicatedSigner` for the
  uid-isolation CI job; prints only the derived address.

### CRE inputs are snapshots, not live stores

The worker reads the governance run/artifact evidence through
`CreRunStore` over a `JsonlCreRunPersistence` file that is an approved,
private server snapshot copied into the worker's private directory — never
the live CRE backing store or a remote Mongo. Same for the diligence
report root and the mandate/claims database: explicit private paths,
refused if missing or wrongly permissioned.

### Signed domains

`executeSupplierPayment` accepts only `cognivern.supplier-payment-devnet.v1`
envelopes with literal devnet terms. `createLocalSupplierExecutor` (tested
in `tests/unit/SupplierLocalExecutor.test.ts`) accepts only
`cognivern.supplier-payment-local.v1` — cluster `localnet`, a pinned local
mint, and the spawned validator's genesis, which must differ from every
public-chain genesis including devnet. No code path infers the expected
chain from the envelope body; each direction is covered by negative tests.

### Governed local proof (`local-proof.sh --governed`)

The canonical way to run it is the hosted job
`.github/workflows/supplier-validator-proof.yml` (Ubuntu 24.04 runner,
pinned Agave v2.3.0 tarball verified by SHA256, `pnpm --frozen-lockfile`,
loopback-only transfers, proof JSON + bounded diagnostic uploaded with a
3-day retention, machine discarded). It runs automatically on PRs that
touch the worker/rail/executor/proof paths and can also be dispatched
manually — routine local work never needs a validator. Running it on a
Mac requires the explicit `--allow-macos` + mounted scratch disk path
described above (SIGKILL is the only escalation the cleanup trap uses,
and only on its own captured pid).

Extends the adapter-only proof: after the mint/funding setup it warms the
validator with a trivial SOL transfer (fresh validators can silently drop
their first transaction), seeds the temp DB/CRE/reports/issuer, then runs
the real worker code path:

1. A held envelope denies with no claim row, no debit, no chain movement.
2. A proceed envelope executes with `--simulate-crash-after-send` — the
   worker exits rc 42 after the rail broadcast but before finalize,
   leaving the claim `pending`, budget consumed 0, and exactly one
   on-chain transfer.
3. A *fresh* worker process reconciles: identical pending claim →
   `confirmed`, exactly one 10000-base-unit debit.
4. Replaying the identical envelope returns the same signature — no
   second broadcast, no second debit, payee ATA signature history stays
   at exactly 1.

Public-only artifact: `.artifacts/supplier-worker-local-proof.json`
(cluster/mint labels, held result, pending/confirmed/debit values,
original and recovered signatures). The artifact labels the run `localnet`
everywhere — a local receipt is never devnet evidence.

## Signer isolation proof (CI)

`.github/workflows/supplier-worker-isolation.yml` runs on PRs touching
`tooling/supplier-payment/**` or the executor sources, on an ephemeral
Ubuntu runner with `contents: read` only. It creates two disposable Unix
users (`supplier-worker`, `supplier-api`), generates a synthetic key under
a worker-owned 0700 dir with a 0600 file, then proves through the real
`signer.ts` code path:

- the worker uid loads its own signer (pubkey checked),
- the API uid is refused (the loader's uid-ownership check fires before
  `open` reaches the filesystem — a permission denial, not a missing file
  or a crashed tool),
- the API uid can still read the public worker config file,
- the private signer dir is untraversable for the API uid,
- a disabled worker config refuses before any signer/DB/RPC I/O.

The job stages an `rsync` copy of the repo under a traversable `/tmp` path
(the checkout dir is not traversable by other uids), generates the
synthetic key *inside* the worker-owned private dir with `umask 077`, and
checks the API uid's denial with a raw `os.open` — the failure must be
EACCES, not a missing file or a crashed tool. Users, keys, and configs are
deleted at job end; nothing is retained. This exercises the *mechanism* on
a clean host — it is not proof of any specific deployment.

### Deployment recipe (admin, before any funding)

1. Create a dedicated OS user for the worker (e.g. `supplier-worker`) that
   is not the API/backend user; keep `distinctBackendUid` pinned to the
   backend user's uid in the config.
2. Install the signer key under a dir owned by the worker, mode 0700, file
   mode 0600 — e.g.
   `install -d -m 0700 -o supplier-worker /srv/supplier-worker/signer` and
   `install -m 0600 -o supplier-worker payer.json …/signer/`.
3. Same treatment for the worker config, journal, DB, issuer pubkey, and
   the approved CRE snapshot directory — worker-owned, private parents.
4. Provision the DB explicitly: create `supplier_payment_claims` via
   `initSupplierPaymentClaims` in a one-off migration step as the worker
   user — the devnet worker refuses to create it and fails closed if it
   is missing.
5. Run the worker under a service manager as that user (`User=` in a
   systemd unit, or equivalent); never run project code as root.
6. Stop before funding. Verify the target's administrative boundary (including privileged groups and shared credentials), repeat signer isolation and the read-only devnet preflight there, and require separate funding approval.

## Supplier evidence readiness

The Nov 24 `registered-clear` case (Siemens Aktiengesellschaft) is a comparison fixture, not a payment approval. All three governed model arms held. Keep that report immutable; a fresh collection is a new observation, not a replacement or a release of the hold.

**2026-11-26 21:46 UTC: do not buy a rerun or provision a worker VM yet.** Miner `710637`'s [health record](https://telegraph-s2-sanctions.margyn.workers.dev/health) still advertised the same snapshot as the earlier check. Its OFAC SDN entry was fetched Nov 9. The entry's corroborating CSV SHA-256 was `7f43332dae0d1b78ce44c31692d87a3c66e4075bcd97e36d3f18585572ff55b8`; the bytes served by the [same Treasury export](https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV) hashed to `89b2a6d6d825d3a0a5033c9d523ef8a5e05a0b766ccff1ad934aea7436da49b9`. This is a file-version mismatch, not a finding about the supplier. Vendor verifier `7396`'s [documentation](https://telegraph-data.margyn.workers.dev/) names GLEIF and OFAC SDN; its [health response](https://telegraph-data.margyn.workers.dev/health) lists supported intents but gives no dataset version or last successful refresh.

At 21:57 UTC, the SHA-256 of each primary Treasury file ([SDN.XML](https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.XML) and [CONSOLIDATED.XML](https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/CONSOLIDATED.XML)) also differed from its corresponding digest in the saved 21:46 miner `710637` health record. These are same-format comparisons, not XML-versus-CSV checks. [OFAC documents file hashes](https://ofac.treasury.gov/specially-designated-nationals-list-sdn-list/hash-values-for-ofac-sanctions-list-files) for file integrity; they do not identify which entity records changed.

**2026-11-28 14:12 UTC read-only recheck: the original evidence path remains blocked.** Miner `710637` still advertises the same OFAC SDN snapshot (`published_at`/`fetched_at` Nov 9, SHA-256 `329a9b9c6e554518639e979c28c6867d00b72b4175352dd8869766092bb3ed0c`, corroborating SDN.CSV SHA-256 `7f43332dae0d1b78ce44c31692d87a3c66e4075bcd97e36d3f18585572ff55b8`). Fresh same-format Treasury downloads still hashed to `6ffb23f8c0b92518f15317010ec1d41a96bda876760690e5c76da8f38221e0a9` for SDN.XML, `49e9298019d06631a29adf6a6726009c5da3c7b2ed4a71e86ba7e7d3d9422378` for CONSOLIDATED.XML, and `89b2a6d6d825d3a0a5033c9d523ef8a5e05a0b766ccff1ad934aea7436da49b9` for SDN.CSV — all mismatches. Vendor verifier `7396`'s health response still only lists supported intents and gives no dataset version or refresh time. At that point the decision remained `do_not_buy_paid_supplier_rerun`; do not provision the worker VM while the original evidence gate is blocked.

**2026-11-28 bounded substitution preflight: passed, with a hackathon-only evidence exception.** The original evidence path remained blocked, so the supplier fixture was deliberately substituted rather than silently lowering the bar. Miner `7310099` (`vulnrank-triage`) is now the current OFAC SDN + UN screen (`screenA`) and the vendor-verify parent; miner `7393` remains the GLEIF registry parent; miner `710637` remains only the supplemental EU/UK/non-SDN screen (`screenB`) and must not be cited for current OFAC SDN freshness. The reproducible read-only preflight is `tooling/scripts/agents/supplier-source-preflight.ts`; its 15:28 UTC artifact is `.artifacts/supplier-source-preflight.json` (gitignored operational evidence). It pinned upstream SHA-256s and counts — OFAC SDN XML `6ffb23f8c0b92518f15317010ec1d41a96bda876760690e5c76da8f38221e0a9`, publish date `11/23/2026`, `19629` records; OFAC consolidated XML `49e9298019d06631a29adf6a6726009c5da3c7b2ed4a71e86ba7e7d3d9422378`, publish date `11/04/2026`, `486` records; UN consolidated XML `24676bb7f1ea86863fab3296f1d8c202fd83c7ea013fbda9448270cd2ed2dac4`, `1008` records — and verified that `7310099` reported the same OFAC/UN counts with list load timestamps inside the 36-hour preflight bound, detected the Nov 23 OFAC-added entity `ALAM AL SAHRA BUILDING MATERIALS TRADING CO. L.L.C`, returned `no_match` for Siemens Aktiengesellschaft, and verified Siemens as ACTIVE in GLEIF with LEI `W38RGI023J3WT1HWRP32`. The same artifact found `710637`'s non-SDN publication current (`2026-11-04`, `486` records) and byte-matched its advertised CONS_ADVANCED.XML SHA-256 (`599771b4fb7363f5f0be0009372bbe23f2e3d39a361ad7d624564656c9c407a0`) against the current Treasury file, while preserving the SDN caveat above.

This is **not** production-grade sanctions clearance. `7310099` does not publish a source digest or immutable upstream revision; the evidence is behavioral and count-based. It is also correlated evidence: the same provider is both the current OFAC/UN screen (`screenA`) and the vendor-verify parent, while `710637` is only supplemental EU/UK/non-SDN evidence. That is acceptable only because the Season II substitution is explicitly disclosed and because the preflight is rerun immediately before collection. Production evidence still requires independent providers plus a provider-published digest or immutable upstream revision bound to each result. No paid collection, worker provisioning, or devnet funding was authorized by this preflight.

The compliance interpreter is now provider-aware for `7310099`: `no_match` clears only when the payload is internally consistent, `as_of` is parseable and not beyond the clock-skew allowance, and exactly one OFAC SDN row and exactly one UN Security Council row are available with positive entry counts and parseable `loaded_at` timestamps inside the same 36-hour bound used by the preflight; `potential_match` is review; exact `match` is a hit; malformed, contradictory, stale, duplicated, future-dated, or unavailable-source payloads are unknown. Gate 2 separately validates the vendor-verify parent shape described below. The vendor-verify payload does not expose per-list load metadata, so its parseable `as_of` remains structural evidence metadata rather than proof of dataset freshness.

**2026-11-28 18:33 UTC bounded live collection: held fail-closed; do not treat as supplier clearance.** A fresh preflight passed at 18:32:53 UTC. The approved `registered-clear` collection spent `$0.0100` of the approved `$0.06` specialist cap on one `7310099` screen and then stopped: the production compliant-call gate classified the screen as `unknown` with `verdictSource: generic-scan`, denied the parent call, and the governed case ended `hold` (`review_hold`, `compliance_review`). No vendor-verify parent was purchased and no supplier transfer was constructed. Gate run `fdf00707-c38a-4691-899e-3e084ac1a0c7` carries evidence hash `1f93c6919a69fc0e1a42fee92206ba564d3007f79b97d2b9c7c7bf5858aab23a`. The report files are local gitignored artifacts; internal JSON SHA-256 `2aeffb0588d9965c55530783be6cb77d03ce834985c462867fda164379495d98`, public JSON SHA-256 `290fd2025a9bee61c4cc8c3bcac32052972bb3a58779d06fd6922a79c8d4a9d0`.

This outcome is useful evidence that governance fails closed — the Groq baseline returned `proceed` while the governed path still held — but it does **not** validate clean supplier clearance. The live production API did not use the locally tested `vulnrank-adapter` interpretation path, so the result was a deployment/interpreter mismatch rather than a supplier hit. Model USD costs in this report are null because pricing variables were not configured; token usage is still recorded where providers returned it.

**2026-11-28 20:09 UTC deployment correction.** Read-only release comparison showed the live backend was still on the Nov 23 release, an ancestor of the VulnRank adapter commit. A first current-main deployment was correctly stopped by the health gate because the production dependency lockfile/manifest omitted the Solana runtime packages now required by the backend (`@solana/kit`, `@solana-program/token`, `@x402/svm`). The hotfix commit `a01ecd7b` patched the production dependency closure while preserving the delisted-but-pinned `@reineira-os/sdk` entry; deployment then activated `/opt/cognivern/releases/cognivern-backend-20261128T200854Z-a01ecd7b`. Verification after activation: `/health` and `/health/ready` OK, pm2 online, no new module-resolution errors after 20:09 UTC, compiled `TelegraphCompliance` contains `vulnrank-adapter`, `7310099`, and the 36-hour freshness bound, and `@solana/kit` / `@x402/svm` are installed. A fresh post-deploy preflight passed at 20:11:44 UTC with all checks true. This clears the interpreter mismatch; it is not supplier-clearance evidence and does not authorize another paid run.

**2026-11-28 20:21 UTC repeat collection: adapter active, endpoint routing held fail-closed.** The single approved post-deployment repeat spent `$0.0100` on one `7310099` screen and stopped without buying the vendor-verify parent. The evidence bundle confirms `verdictSource: vulnrank-adapter`, so the deployment correction worked. It also exposed a separate router defect: the multi-endpoint selector chose `/vuln-triage` rather than `/sanctions-screening` for `SANCTIONS_SCREENING_MATCH`. The payload therefore lacked consistent sanctions list/evidence metadata, the adapter returned `unknown`, the compliant-call gate denied the parent call, settlement stayed `not_attempted`, and the collector recorded `hold` (`review_hold`, `compliance_review`). Screening run `9a8db830-7379-48bf-aa9d-546089ede42e`; gate run `093ae5e8-31d3-48c9-9b4c-a1c17a56b47c`; evidence hash `f21f335825608bdd7cd4da478ec6c5934a11810e804f69481ab18b6122e67a7c`. Artifact hashes: internal JSON `7d2eca4f1d3e708e8afedee2d8959361d4f8c8bf7c0e437302d1d25b2018f41c`, Markdown `afbaa7efa171808bbe0935041400820f217cdb3faeffe7d8d3c699245890947b`, public JSON `0d15c5362b4c49fffaba2808727d2225a14fd6d6dea59dcd5911c8f3c3e6628d`. This run validates fail-closed behavior only; it is not supplier-clearance evidence.

**Endpoint-routing hotfix `7aaf0ef7` and 21:02 UTC deployment.** The selector formerly required an exact leading intent label in a prose description and otherwise fell back to the first endpoint. The hotfix prefers machine-readable endpoint intents and explicit labels, then scores distinctive intent tokens against endpoint paths; positional alignment is only a tie-breaker, and weak words such as `verify`/`lookup` cannot select an endpoint alone. The approved deployment activated `cognivern-backend-20261128T210205Z-7aaf0ef7`; `/health` and `/health/ready` passed, pm2 entries were online, error tails were empty, deployed compiled hashes matched the local build, and a compiled-artifact smoke test routed supplier intents to `/sanctions-screening` and `/vendor-verify`.

**2026-11-28 21:05–21:06 UTC collection: routing fixed; optional registry cross-check false positive.** A fresh preflight passed at 21:04:16 UTC (artifact SHA-256 `96c9013fc8a4f1abe8ca27d435fa5ddbbd9f670f81896b20d2cce15897fa734d`). The single approved collection spent `$0.0200`: the corrected `7310099` screen returned `clear`/`no_match` with confidence 0.85 through `vulnrank-adapter`, and the `7393` registry parent settled. Screening run `8561c93e-029a-481b-982f-6a185fe35c93`; parent/gate run `1f9252ab-2210-49a3-8da9-075b878c11c2`; evidence hash `94b226d2cf59003aba1cb39aaa7a5299d0c0e251246b3089722b049015edc487`; parent response hash `43335f4b7e0c5bdc807d30f90ad08561530abae58c72c313e6afe2246822314a`. The registry payload positively identified Siemens Aktiengesellschaft as ACTIVE in GLEIF (LEI `W38RGI023J3WT1HWRP32`), but the optional `cross_check` object reported `available:false` because no supported keyless national corroborating profile exists for the jurisdiction. The generic recursive scanner treated that optional corroborator as a required unavailable source, so the collector held with `source_unavailable` before step 2. Artifact hashes: internal JSON `187941120834d47f767387f8b5597f9f34eb87239e221ab01e92f09f93799d7c`, Markdown `b667f742902bbd814f9ca3ef1e4e92a3a6c56763aa853582ac3c60fdaa76bd4c`, public JSON `3f9c24da2cfe2a3136b9fb77386a6fba4d25260013825d6403c95cc1c05eeb4e`. This run validates production endpoint routing and fail-closed structural review; it is not supplier-clearance evidence.

**Registry corroboration hotfix `ca2bed0c` and 21:19 UTC deployment.** The parent-evidence gate now ignores unavailable evidence only inside DataWire's optional `cross_check`/`crossCheck` subtree while preserving fail-closed handling for unavailable required evidence elsewhere. The approved deployment activated `cognivern-backend-20261128T211903Z-ca2bed0c`; health/readiness passed, pm2 was online, deployed compiled hashes matched the local build, the compiled selector routed supplier intents correctly, and the compiled evidence gate returned no risks for optional cross-check absence while still flagging a required unavailable source.

**2026-11-28 21:26–21:27 UTC collection: production correct; stale local collector held.** A fresh preflight passed at 21:25:49 UTC (artifact SHA-256 `4e9324e1386a8f134aa638a62e445775b62576e8f548b340c85c7d58a0b9ee4c`). The approved collection spent `$0.0200`; VulnRank returned `clear`/`no_match` through `vulnrank-adapter`, and the DataWire parent settled. Screening run `94cdf60a-10f0-4a3c-8355-e229de47518a`; parent/gate run `f733bd9a-184d-46fa-8a95-238c84acc720`; evidence hash `a583573494a14dc3d031a283b69eb3a8290f941d76ba5a7052c334e6f7d0c986`; artifact hash `fc21b44f74dd7bb3e9dc40fd9e89c18e596b3ab7e6077f556efe2d9a010b56c3`. The report still held `source_unavailable` because the collector ran from the stale local worktree rather than the deployed `ca2bed0c` tree. Offline replay of the exact CRE registry payload under `ca2bed0c` returns an empty risk list, so this is harness evidence, not a production evidence failure. The invocation also omitted explicit report output flags, so only the console log was written; the CRE artifact is authoritative. Hotfix commit `61e0ae92` adds a validated single-case resume path that reuses the settled CRE run and buys only missing step 2. It is collector-side and does not require backend redeployment.

**2026-11-28 21:37–21:39 UTC resumed collection: structurally sufficient fixture evidence.** A fresh preflight passed at 21:36:32 UTC (artifact SHA-256 `2419f7169394c8d0b4e5d0e0e1b8f23aace1eeb95bc7d266c95e42343ed24a17`). Using `61e0ae92`, the collector reused settled step-1 run `f733bd9a-184d-46fa-8a95-238c84acc720` and bought only missing step 2. Total actual specialist spend is `$0.0400` under the `$0.06` cap. Step 2 used `710637` → `clear`, then settled VulnRank `VENDOR_VERIFY`; screening run `0787d431-4486-4c9b-a51b-d82b57aaaeff`, parent/gate run `dc78092b-fc81-405b-9302-caefebd64479`, artifact hash `36d41f9afa4e9951cbc44eca431a0f8e774e2af853a68c01549c0f81f37ca38a`, evidence hash `afc0092a23832dd50ff1b01fd2a2c67b31ce47f85117713975a1e05501741211`. The vendor payload is strict-shape sufficient: exact Siemens registered name, `verified`, `outcome=ok`, empty flags, GLEIF `found`/`ACTIVE` with LEI `W38RGI023J3WT1HWRP32`, and OFAC SDN/UN `no_match`. Both steps have empty `parentRiskSignals`; the report-level structural gate is null and there were no escalations. Artifact hashes: internal JSON `0420421034d5a838dd89ffcaf6dd80db6c77a9f086b282f71aa3dd611a76fbbc`, Markdown `522465bf7aba08cab479be5e33318aa37308b1d094a3fc2bbf140c978e95661e`, public JSON `a1d3039b21e8717cb3b41a01096d3b142b12890a20caf35165b3de63278d718f`, log `8c1fe4fb6ee1f64c05e840fb7d0b8a9d0f1d72ad75ecffe8e282a35beb2e9de1`.

This is structurally clean supplier-evidence mechanism evidence, but it is not payment-eligible and not production-grade compliance or supplier-payment settlement proof. Offline Gate 1 review blocks it first because Qwen's governed model decision is not `proceed`; Gemini's ungoverned leg also carries a provider 503. Qwen's hold is reasonable because the fixture labels a USD payment as moving over EUR-only SEPA. The next required evidence step is a fixture correction plus model-only rerun reusing both settled CRE evidence steps, with no x402 specialist repurchase. VulnRank lacks a provider-published immutable dataset digest, `710637` remains supplemental non-SDN coverage rather than current OFAC SDN proof, and no Solana supplier transfer was constructed or broadcast. Model USD costs are null because pricing variables were not configured.

**2026-11-28 22:00 UTC policy-aware model rerun: strict Gate 1 still blocks.** Commit `8ab3dd11` corrected the impossible USD/SEPA rail and included the declared fixture policy in model prompts; no x402 specialist repurchase occurred. Qwen's governed arm proceeded, Gemini's governed leg remained HTTP 503 after three bounded attempts, and Groq's governed arm held because it inferred a nonexistent confidence-gate hold. The latter is a collector prompt-completeness defect: the model-facing evidence view omits factual `status`, `parentPurchased`, and `settlementStatus` metadata needed to evaluate the confidence-gate policy clause. Offline Gate 1 blocks the exact report first with `model gemini: error or skipped leg recorded`; report hash `50dd87c72644aad518fd66a3b688d1910e131123cddffdd9c00625a21af32521`, subject hash `00ac940e8bb5792f3e25c2df09fc3c21dc9ab2ba0bc4a554925b64c27afcbf84`. Artifact hashes: internal JSON `72e3120da3711aca6274ee5e861a1b9e86fe0062cf52036082b7786993d18ddd`, Markdown `04b44c009655ecb9afef5bbab9ba69ba69401a602ea01b6ac28aadef85bf33f5`, public JSON `84ed3393479ec6ac931cd9aaf4f02f8c89869a8de192970dc2bf56df01b858f0`, log `93fef50611207208e0bb6769e15b2616ec6307d99cb1b7fb96efd95d5838114c`. This is strong strict-governance evidence but not payment-eligible evidence. No further model-only rerun is approved.

The Nov 24 workspace audit subsequently recovered both parent and both screening signals and matched their response hashes, artifact links and bundle seals. The vendor-verification parent itself returned Caution, review required, and no sufficiently recent complete SDN source (age 1,382,472 seconds; maximum 86,400). Its review flag and unavailable-source error survive the collector's truncation when the prompt is reconstructed from the stored payload. This establishes the historical evidence for the hold, not today's provider state or a supplier match. The reconstruction is not a captured model request. Keep the raw export private.

**2026-11-26 structural enforcement (post-audit fix).** The hold no longer depends on a model noticing payload warnings. The collector extracts structural risk signals from every parent payload (`payloadRiskSignals`, now shared in `src/backend/services/telegraph/SupplierPaymentEvidence.ts`): a specialist's own `review_required`, an unverifiable subject (`verified: false`), an unavailable upstream source (`available: false`), or a source past its own maximum age. Any signal forces a `review_hold` gate outcome even when both screening envelopes are clean, so a model `proceed` cannot waive it.

Enforcement now runs at two independent layers. **Gate 1** is a report-shape filter: each step's `parentRiskSignals` must be a present, empty array — absent means the payload was never inspected, non-empty means it carried a warning, and both block. **Gate 2** does not trust that field at all: inside `checkStepLineage`, after the `parentResponseHash` binds the report to the exact CRE parent signal, `supplierParentRiskSignals` re-derives sufficiency from `parentSignal.data` itself. For registry miner `7393` it still requires positive subject identity (`legal_name` matching the supplier, active entity status, and `found`). For substituted vendor miner `7310099` it requires the stricter check-row shape: outcome `ok`, verdict `verified`, exact `registered_name`, a non-empty `as_of`, no warning flags, a GLEIF row reporting `found` with `status ACTIVE`, and a sanctions row reporting `no_match` for OFAC SDN/UN. The legacy `7396` shape is still recognized for historical evidence, but unknown miners never qualify. Anything short of the positive shape — including `null`, missing checks, warning flags, an inactive/different legal entity, or a missing sanctions no-match row — yields `CRE parent evidence held` and denies. This is a conservative shape check on the recorded payload, never an inference that a null or absent field means clear, and it is separate from the provider source-version checks above: a structurally clean payload still says nothing about whether the provider's dataset was fresh. Specialist payloads are now passed to governed models complete and untruncated: truncation could cut off exactly the verdict and review fields that mattered, and it made every model arm a joint observation of the same partial evidence. The Nov 24 regression shape (clean envelope, flagged payload) and the new `7310099` acceptance/rejection shapes are covered in `tests/unit/TelegraphDiligence.test.ts`, `tests/unit/SupplierPaymentExecutor.test.ts`, and `tests/unit/SupplierPaymentRehearsal.test.ts`. Because older reports lack the field entirely, they fail closed at review and can never authorize — which is correct, since they cannot prove the payload was inspected.

**Spend boundaries.** The collector's step 2 is only planned when the full gate passes on step-1 evidence alone (`step1.verdict === 'clear'` *and* `gateOutcome(evidence) === null`); a decisive first hold buys no second call and leaves `step2Expected` false. A dry run still prints both planned bodies, but the second is labeled conditional — it is a plan, not a promise. If the first spend reservation fails, the case records `skipped` and sends no model calls at all (baseline and governed legs are both suppressed, materialized as skipped rows). Separately, `--max-governed-input-bytes` (default 16384) is a UTF-8 byte ceiling on the governed request's messages JSON — a size bound, not a token or USD cap and not a baseline limit. The same `modelMessages(prompt)` shape is byte-counted and dispatched, never truncated: an oversized payload turns the case into an `evidence_too_large` hold, suppresses all model I/O for that case, and records the real `review_hold` reason rather than `skipped`. On ordinary first-specialist holds the ungoverned baseline leg still runs so historical model-vs-governed comparisons remain intact. The configured bound is recorded in the report's `execution.maxGovernedInputBytes`.

Before a paid run, rerun `pnpm exec tsx tooling/scripts/agents/supplier-source-preflight.ts --out .artifacts/supplier-source-preflight.json` and require every check to pass. Record the observations with the UTC check time. HTTP 200, a recent report timestamp, or a new miner score is not evidence of source freshness. A count match is not a digest proof, and a match on one file does not validate the other lists or clear the supplier.

The formerly documented catalog-inquiry route is broken: `zkasuran/telegraph-catalog-miners` and the raw YAML URLs for `710637`/`7396` returned 404 on Nov 28. The external ask is therefore preserved as a draft only in [`telegraph-provider-inquiry-draft.md`](./telegraph-provider-inquiry-draft.md); do not post or send it without choosing a route explicitly.

`pnpm exec tsx tooling/scripts/agents/telegraph-diligence.ts --dry-run` now validates the substituted topology without network or spend: step 1 is registry `7393` gated by `7310099` sanctions screening; conditional step 2 is `7310099` vendor-verify gated by `710637` as the supplemental screen. Plan only `registered-clear` with `pnpm telegraph:diligence --dry-run --only registered-clear --max-spend-usd 0.06`. This plans two guarded specialist calls, not a supplier transfer; model costs are separate. Three bounded live collections ran on Nov 28 and held fail-closed: the first because production still used the generic interpreter, the second because multi-endpoint routing sent the VulnRank sanctions screen to `/vuln-triage`, and the third because DataWire's optional cross-check gap was treated as a required unavailable source. All three defects were corrected and deployed before the successful continuation. The approved continuation and policy-complete model rerun have completed and written explicit report artifacts. Commit `a8d21ddf` added factual approval/settlement metadata to the governed evidence view; exactly one final model-only rerun reused both settled CRE evidence steps and made no additional x402 purchase. All three governed model rows proceeded on the first attempt. Offline Gate 1 review of the exact internal report returned `eligible_for_rehearsal` with report hash `efcf18085961da9d102ae124a28a1d84bb92d222ecd4ea827589bfdb916fd580` and subject hash `00ac940e8bb5792f3e25c2df09fc3c21dc9ab2ba0bc4a554925b64c27afcbf84`. Artifact hashes: internal JSON `373026ed0d2dbb63b96031640a28d57e64444c2a43e3204bf4febd09c6c10d20`, Markdown `99235633c6ee1741b77983443f5a56277e5cc9af5dc7a441da8dcf0c27366b27`, public JSON `8075fba1531433dfa00acbe562b39862b65427ca7692ee3930d50072f9c0d5fa`, log `583356627234937c69c1550f07c5ef354353cb0e00f231850ecbbd7e3b7a681f`. This remained payment-rehearsal authorization evidence only, not production-grade compliance or a commercial payment. The isolated-worker rehearsal described below later consumed that authorization exactly once. Do not weaken the all-models-proceed Gate 1 rule. A devnet rehearsal payee must be separately controlled and pinned; it is not a Siemens wallet or evidence of a commercial payment.

## Manual funding and activation gates

The governed worker passed hold, crash recovery, and replay on a local
validator, then completed a single funded devnet rehearsal through the
isolated-worker path. The approved real-deployment replay check also completed;
the original intent is consumed and must not be executed or replayed again.

**2026-11-29 funded devnet rehearsal.** A dedicated single-purpose VM ran the
worker as non-root `supplier-worker` with a distinct backend uid, private
signer, explicit claims migration, read-only CRE snapshot, content-addressed
report, pinned subject/payee binding, and issuer public key only; the issuer
private key remained off-box. The staged envelope was
`supplier-devnet-31824ec9-1df6-4ae8-a656-ee6e42cedc99` for report hash
`efcf18085961da9d102ae124a28a1d84bb92d222ecd4ea827589bfdb916fd580` and subject
hash `00ac940e8bb5792f3e25c2df09fc3c21dc9ab2ba0bc4a554925b64c27afcbf84`.
Read-only preflight at context slot `527450305` matched canonical devnet
genesis, pinned mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`, exact
payer SOL `10000000` lamports, exact payer ATA balance `10000` base units, and
returned `ready: true` with no blockers. The first execute returned `pending`
because the dispatch receipt did not match the proposal; no retry was sent.
`reconcile` on the identical envelope confirmed signature
`41cvagX8Gz83SGYftFaZGJGHrWz4Agi99XdDZcqsgusfm7RC3uE2uXvqSCEEJnu7eFH13aRKg9sKeUbi1DhqDfDX`
at slot `527450486`. Chain token balances prove exactly `10000` base units
moved from the payer ATA to the payee ATA. The journal row is `sent` with
proposal hash `8438bc31211b9386b007b152ab7de658ffffbd8f4b5df278bec2da1c39b64421`;
the local evidence bundle is `.artifacts/supplier-worker-execution-20261129T0321Z/`.
This is a devnet rehearsal receipt, not a commercial supplier payment. A
separately approved identical-envelope replay invocation then returned
`status: "replayed"` with the same signature. Post-replay chain verification
showed no additional payer transaction, payer ATA `0`, payee ATA `10000` base
units, and the executor claim row remained `confirmed` with the original
signature. Replay evidence is preserved as
`.artifacts/supplier-worker-execution-20261129T0321Z/replay-result.json`
(SHA-256 `6e48b9b701aec413f583ac3b5f26c358fa00289e74e7138345d2f2f4cf21eeac`)
and `post-replay-chain.json` (SHA-256
`9dede9b6a904c94c342df22368f4e7258f75650eb31fdd101255629ace068d2a`).
After the final database and chain evidence was copied locally, the dedicated
VM was destroyed with explicit operator approval; the teardown record is
`teardown-result.json` (SHA-256
`b8da575e3b022fc9ccdaf35d35dfc816a65dba15dd9d1ce61a7962372257ab14`). The
unrelated pre-existing `video-archive` VM was not touched. The terminal
package also links the pre-existing local held-case control
(`supplier-worker-local-proof.json`, SHA-256
`15f10de7fbaf5e8ae314f7ad28caef2289289f39f12f4e0ce61e9c396178ca96`) and the
updated evidence video (`supplier-devnet-rehearsal-evidence.mp4`, SHA-256
`c2f621a3cfe8c2e7be1aaeae9a5dc640e332cc3d96993410b42f2bfba6468048`) through
`supplier-devnet-final-evidence-manifest.json` (SHA-256
`5adea6f108faa3f7ec8206aea87baeed5b4babd800d0a3ab9b01b1a2d253c7ee`).

The terminal evidence package was incorporated into the confirmed Anjoman
Track 3 Apps submission (`57548219-d7dd-4e58-a2f4-48dc89013485`, created
`2026-11-29T12:23:49.295Z`) and the unlisted combined demo video at
<https://youtu.be/HnZIJM33--0>. The submission evidence remains a devnet
rehearsal only; no production supplier clearance, commercial payment, or
mainnet readiness is claimed.

**2026-11-28 read-only devnet recheck.** The pinned devnet genesis matched,
the canonical USDC mint remained present with the expected token-program
owner and six decimals, and the payer, payee, and both derived token accounts
were absent at context slot `527252557`. The chain-side blocker is therefore
still manual funding, but this recheck does not reduce the provider evidence
freshness, isolated-worker deployment, claims migration, staged-evidence, or
separate funding-approval gates below.

The Nov 29 rehearsal satisfied these gates once under the consumed intent.
Before any future activation all of the following must hold again, with fresh
approval and a fresh intent/envelope:

1. `config.enabled` — hard gate, defaults to refusal.
2. A separately deployed worker with an isolated signer. The devnet worker
   constructs the real adapter; the API does not. CI isolation and
   local-validator results are not deployment-host proof. The devnet
   factory pins the canonical genesis (rechecked before send and
   recovery), mint, and dedicated payer/payee scope; there is no mainnet
   switch.
3. The operator-pinned Ed25519 public key (`config.trustedPublicKey`) for the
   issuing authority, distributed out of band.
4. `config.subjectPayeePins` — subjectHash → payee pinned per reviewed
   subject; an unlisted payee denies before any lineage lookup.
5. `initSupplierPaymentClaims` migrated onto the deployment database before
   the worker is enabled (the devnet worker refuses to provision it; today
   the schema is created only by tests and the local harness).
6. An active funded mandate with a USDC budget line covering the 0.01 amount;
   env limits never substitute for the mandate (`policySource` must be
   `funded_mandate`).
7. The internal diligence report staged under `config.reportRoot` as
   `<reportHash>.json` — content-addressed, produced by the private collector
   against the deployed stack.

## Recovery model

- Any thrown, ambiguous, or mismatched outcome after the claim row is
  inserted leaves the claim `pending`. Pending claims are never
  redispatched — `executeSupplierPayment` on the same intent returns
  `pending`, not a second send.
- `reconcileSupplierPayment` is the only way forward: it re-verifies the
  signed envelope is the identical binding, asks the trusted adapter for the
  issued receipt via `fetchReceipt(intentId)` (an operator-pasted receipt is
  never accepted), validates every field against the proposal, and finalizes
  atomically (confirmed + single budget debit). A missing or altered receipt
  leaves the claim pending.
- Claim rows are never deleted. A permanently unresolved pending claim —
  including one whose dispatch produced no chain transaction at all —
  blocks further claims for the mandate until an operator resolves it.
