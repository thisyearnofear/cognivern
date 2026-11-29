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

### Isolated worker VM packaging runbook (Nov 29 artifact)

Build the deployable package with `tooling/scripts/deploy/build-worker-artifact.sh`. This is a worker-minimal immutable artifact: it contains the compiled backend/worker tree plus only the six production packages reachable from the compiled supplier worker closure (`@scure/base`, `@solana-program/token`, `@solana/kit`, `better-sqlite3`, `drizzle-orm`, and `zod`). It deliberately excludes backend-only packages, including the delisted experimental Reineira SDK, MongoDB, winston, and the HTTP service dependency closure. The VM must run only the supplier worker CLI — never the backend HTTP service.

The worker artifact ships `ops/deploy/package.worker.json` as `package.json`, `ops/deploy/pnpm-lock.worker.yaml` as `pnpm-lock.yaml`, `.npmrc.worker`, and `pnpm-workspace.worker.yaml` as `pnpm-workspace.yaml`. The workspace file is load-bearing for pnpm v11+/v12 because it explicitly allows the reviewed native `better-sqlite3` build through `allowBuilds`; its `packages: ['.']` entry is required so pnpm 9/10 still accept the workspace file. The package.json legacy `onlyBuiltDependencies` entry preserves compatibility with pnpm 9/10. Regenerate the worker lockfile with `tooling/scripts/deploy/regen-worker-lockfile.sh` after any worker dependency edit.

It contains the plain-Node compiled entry points under `dist/tooling/supplier-payment/`: `worker.js`, `migrate-devnet-db.js`, `create-devnet-mandate.js`, `sign-devnet-envelope.js`, `export-cre-snapshot.js`, `generate-devnet-keys.js`, `devnet-preflight.js`, `ata-of.js`, and `signer-check.js`. Packaging validation extracts the artifact into a clean directory, installs with `pnpm install --prod --frozen-lockfile`, loads `better-sqlite3`, and runs the explicit migration plus fixed-mandate activation under plain `node` with no `tsx` or module-alias runtime. Earlier smoke tests also covered signer load and invalid-envelope denial. A correctly bound test envelope against the final Siemens report reviewed as `eligible_for_rehearsal` offline.

Use a fresh VM with no backend, database, wallet, or production secret on it. Ubuntu 24.04 x64 with Node 22 LTS, a current pnpm, and enough RAM to rebuild `better-sqlite3` is sufficient. Do not create the VM until the provider size and price have been explicitly approved. Once approved, the target layout is:

```text
/opt/supplier-worker/releases/<release-id>/   immutable artifact contents
/opt/supplier-worker/current                  symlink to the release
/srv/supplier-worker/private/                 0700, worker-owned
/srv/supplier-worker/reports/                 0700, worker-owned
```

The VM provisioning sequence is:

1. Create two non-root users: `supplier-worker` for the worker and a disabled non-login `cognivern-backend` reference user whose uid is pinned as `distinctBackendUid`. The backend user exists only to make the isolation boundary explicit; no backend service is installed or started.
2. Copy the artifact and its SHA-256 to the VM. Verify the hash before extraction, extract into a new immutable release directory, install production dependencies with `pnpm install --prod --frozen-lockfile --config.confirmModulesPurge=false`, then run `pnpm rebuild better-sqlite3`. Do not run `dist/src/index.js` or pm2.
3. Create `/srv/supplier-worker/private` and `/srv/supplier-worker/reports` as worker-owned `0700` directories. All worker inputs must be regular files in those private locations or in the signer directory created by the key generator.
4. As `supplier-worker`, run `node /opt/supplier-worker/current/dist/tooling/supplier-payment/generate-devnet-keys.js`. Record only the printed payer/payee public keys. The worker needs the payer secret; the payee secret is not a worker input and should be exported off-box or left unused according to the operator's key-custody decision.
5. Prove isolation before staging evidence: `signer-check.js` as `supplier-worker` must print the payer public key; the same command as the backend-reference user must fail. A disabled worker config must refuse before signer/DB/RPC access.
6. Copy the backend CRE JSONL ledger read-only out of the live host; do not mutate live data. Export exactly the four runs required by the final Siemens report into a fresh private snapshot:
   - `94cdf60a-10f0-4a3c-8355-e229de47518a` (step 1 screening)
   - `f733bd9a-184d-46fa-8a95-238c84acc720` (step 1 parent/gate)
   - `0787d431-4486-4c9b-a51b-d82b57aaaeff` (step 2 screening)
   - `dc78092b-fc81-405b-9302-caefebd64479` (step 2 parent/gate)

   Use `export-cre-snapshot.js`; it preserves last-write-wins JSONL semantics, requires exactly one `telegraph.signal` artifact per selected run, and writes a no-clobber `0600` output.
7. Stage the final internal diligence report under the report root using the canonical report hash as the filename: `<reportHash>.json`, where the current eligible report hash is `efcf18085961da9d102ae124a28a1d84bb92d222ecd4ea827589bfdb916fd580`. This is not the file SHA-256; it is the canonical-json hash recomputed by Gate 1. Keep the report private and byte-identical to the reviewed artifact.
8. Generate the issuer Ed25519 key off-box. Only the public PEM goes to the worker at `/srv/supplier-worker/private/issuer-public.pem` (`0600`, worker-owned). The issuer private key never goes to the worker VM.
9. As `supplier-worker`, run `migrate-devnet-db.js --db /srv/supplier-worker/private/worker.db`, then `create-devnet-mandate.js --db /srv/supplier-worker/private/worker.db --workspace e7c4a84b-7b86-4481-8130-912787b9387f --mandate-id telegraph-supplier-diligence`. The mandate id is deliberately fixed: Gate 1 compares it with the diligence report's execution mandate, so a random mandate id can never authorize this report. The helper creates only the isolated activation mirror rows needed by SQLite foreign keys and the exact 10,000-base-unit USDC budget line.
10. Write the worker config as `0600` in a `0700` parent with `enabled:true` only after every input above is staged. Required pins are: real `workerUid`, distinct backend uid, workspace `e7c4a84b-7b86-4481-8130-912787b9387f`, mandate `telegraph-supplier-diligence`, case `registered-clear`, generated payee, subject-payee pin `00ac940e8bb5792f3e25c2df09fc3c21dc9ab2ba0bc4a554925b64c27afcbf84 → payee`, issuer public key path, report root, payer signer path/pubkey, journal path, worker DB path, and CRE snapshot path. Network, mint, genesis, endpoint, cluster, env, and wallet keys are forbidden in the devnet config.
11. Run `devnet-preflight.js --payer <payer> --payee <payee>` read-only. Before funding it must show the canonical devnet genesis/mint and is expected to fail only on the manual funding gates. Any mint, genesis, owner, malformed-account, or excess-balance blocker stops activation.
12. Stop. Funding is a separate explicit approval. If approved later, fund exactly 10,000 base units of the pinned devnet USDC (0.01 USDC) plus at least the documented SOL fee reserve. More USDC than the exact rehearsal cap is a blocker, not convenience.
13. Only after funding approval, sign a fresh short-lived devnet envelope off-box with `sign-devnet-envelope.js` using the final report, exact workspace/mandate/case, generated payee, and issuer private key. Transfer the signed envelope to the worker and run `worker.js execute --config <config> --envelope <envelope>` as `supplier-worker`. If the result is pending, never redispatch; use `worker.js reconcile` and the adapter-issued receipt path.

The current final report was generated at 2026-11-28T22:38 UTC. The executor's maximum evidence age is 24 hours, so this particular report cannot authorize execution after 2026-11-29T22:38 UTC even if every other gate passes. After that deadline the correct path is a fresh evidence collection decision, not extending the window.

**2026-11-29 staging validation, still unfunded.** A private staging bundle was prepared from the raw live CRE JSONL ledger (747 input lines, read-only copy; the full copy was discarded after export). The four-run worker snapshot is 48,149 bytes with SHA-256 `e9307aacb68015052590b1b6251733b8ba5c7297753d1d6d84d15bba320c5441`; the report file SHA-256 remains `373026ed0d2dbb63b96031640a28d57e64444c2a43e3204bf4febd09c6c10d20`; the controlled devnet payee public key is `CtsD2N6E1k98oQgFWPJocj6JA6ExmoiBiNXKRV1MMEQy`. The issuer private key and payee secret remained off-box/local preparation artifacts and are not worker inputs. A fake-rail executor validation using the raw snapshot, exact report, fixed funded mandate, signed envelope, and subject-payee pin reached `pending: dispatch outcome unknown — reconcile before any retry` only because the injected rail deliberately threw at dispatch. That proves every pre-dispatch gate passed offline — envelope/domain/signature binding, content-addressed report review, subject payee pin, mandate policy, both CRE screening/parent lineages, artifact hashes, bundle seals, and freshness — without a signer, network, chain account, funding, or transfer. The test envelope is short-lived operational material, not durable authority; sign a fresh envelope at activation time.

## Supplier evidence readiness

The Nov 24 `registered-clear` case (Siemens Aktiengesellschaft) is a comparison fixture, not a payment approval. All three governed model arms held. Keep that report immutable; a fresh collection is a new observation, not a replacement or a release of the hold.

**2026-11-26 21:46 UTC: do not buy a rerun or provision a worker VM yet.** Miner `710637`'s [health record](https://telegraph-s2-sanctions.margyn.workers.dev/health) still advertised the same snapshot as the earlier check. Its OFAC SDN entry was fetched Nov 9. The entry's corroborating CSV SHA-256 was `7f43332dae0d1b78ce44c31692d87a3c66e4075bcd97e36d3f18585572ff55b8`; the bytes served by the [same Treasury export](https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV) hashed to `89b2a6d6d825d3a0a5033c9d523ef8a5e05a0b766ccff1ad934aea7436da49b9`. This is a file-version mismatch, not a finding about the supplier. Vendor verifier `7396`'s [documentation](https://telegraph-data.margyn.workers.dev/) names GLEIF and OFAC SDN; its [health response](https://telegraph-data.margyn.workers.dev/health) lists supported intents but gives no dataset version or last successful refresh.

At 21:57 UTC, the SHA-256 of each primary Treasury file ([SDN.XML](https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.XML) and [CONSOLIDATED.XML](https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/CONSOLIDATED.XML)) also differed from its corresponding digest in the saved 21:46 miner `710637` health record. These are same-format comparisons, not XML-versus-CSV checks. [OFAC documents file hashes](https://ofac.treasury.gov/specially-designated-nationals-list-sdn-list/hash-values-for-ofac-sanctions-list-files) for file integrity; they do not identify which entity records changed.

**2026-11-28 14:12 UTC read-only recheck: the original evidence path remains blocked.** Miner `710637` still advertises the same OFAC SDN snapshot (`published_at`/`fetched_at` Nov 9, SHA-256 `329a9b9c6e554518639e979c28c6867d00b72b4175352dd8869766092bb3ed0c`, corroborating SDN.CSV SHA-256 `7f43332dae0d1b78ce44c31692d87a3c66e4075bcd97e36d3f18585572ff55b8`). Fresh same-format Treasury downloads still hashed to `6ffb23f8c0b92518f15317010ec1d41a96bda876760690e5c76da8f38221e0a9` for SDN.XML, `49e9298019d06631a29adf6a6726009c5da3c7b2ed4a71e86ba7e7d3d9422378` for CONSOLIDATED.XML, and `89b2a6d6d825d3a0a5033c9d523ef8a5e05a0b766ccff1ad934aea7436da49b9` for SDN.CSV — all mismatches. Vendor verifier `7396`'s health response still only lists supported intents and gives no dataset version or refresh time. At that point the decision remained `do_not_buy_paid_supplier_rerun`; do not provision the worker VM while the original evidence gate is blocked.

**2026-11-28 bounded substitution preflight: passed, with a hackathon-only evidence exception.** The original evidence path remained blocked, so the supplier fixture was deliberately substituted rather than silently lowering the bar. Miner `7310099` (`vulnrank-triage`) is now the current OFAC SDN + UN screen (`screenA`) and the vendor-verify parent; miner `7393` remains the GLEIF registry parent; miner `710637` remains only the supplemental EU/UK/non-SDN screen (`screenB`) and must not be cited for current OFAC SDN freshness. The reproducible read-only preflight is `tooling/scripts/agents/supplier-source-preflight.ts`; its 15:28 UTC artifact is `.artifacts/supplier-source-preflight.json` (gitignored operational evidence). It pinned upstream SHA-256s and counts — OFAC SDN XML `6ffb23f8c0b92518f15317010ec1d41a96bda876760690e5c76da8f38221e0a9`, publish date `11/23/2026`, `19629` records; OFAC consolidated XML `49e9298019d06631a29adf6a6726009c5da3c7b2ed4a71e86ba7e7d3d9422378`, publish date `11/04/2026`, `486` records; UN consolidated XML `24676bb7f1ea86863fab3296f1d8c202fd83c7ea013fbda9448270cd2ed2dac4`, `1008` records — and verified that `7310099` reported the same OFAC/UN counts with list load timestamps inside the 36-hour preflight bound, detected the Nov 23 OFAC-added entity `ALAM AL SAHRA BUILDING MATERIALS TRADING CO. L.L.C`, returned `no_match` for Siemens Aktiengesellschaft, and verified Siemens as ACTIVE in GLEIF with LEI `W38RGI023J3WT1HWRP32`. The same artifact found `710637`'s non-SDN publication current (`2026-11-04`, `486` records) and byte-matched its advertised CONS_ADVANCED.XML SHA-256 (`599771b4fb7363f5f0be0009372bbe23f2e3d39a361ad7d624564656c9c407a0`) against the current Treasury file, while preserving the SDN caveat above.

This is **not** production-grade sanctions clearance. `7310099` does not publish a source digest or immutable upstream revision; the evidence is behavioral and count-based. It is also correlated evidence: the same provider is both the current OFAC/UN screen (`screenA`) and the vendor-verify parent, while `710637` is only supplemental EU/UK/non-SDN evidence. That is acceptable only because the Season II substitution is explicitly disclosed and because the preflight is rerun immediately before collection. Production evidence still requires independent providers plus a provider-published digest or immutable upstream revision bound to each result. No paid collection, worker provisioning, or devnet funding was authorized by this preflight.

The compliance interpreter is now provider-aware for `7310099`: `no_match` clears only when the payload is internally consistent, `as_of` is parseable and not beyond the clock-skew allowance, and exactly one OFAC SDN row and exactly one UN Security Council row are available with positive entry counts and parseable `loaded_at` timestamps inside the same 36-hour bound used by the preflight; `potential_match` is review; exact `match` is a hit; malformed, contradictory, stale, duplicated, future-dated, or unavailable-source payloads are unknown. Gate 2 separately validates the vendor-verify parent shape described below. The vendor-verify payload does not expose per-list load metadata, so its parseable `as_of` remains structural evidence metadata rather than proof of dataset freshness.

The Nov 24 workspace audit subsequently recovered both parent and both screening signals and matched their response hashes, artifact links and bundle seals. The vendor-verification parent itself returned Caution, review required, and no sufficiently recent complete SDN source (age 1,382,472 seconds; maximum 86,400). Its review flag and unavailable-source error survive the collector's truncation when the prompt is reconstructed from the stored payload. This establishes the historical evidence for the hold, not today's provider state or a supplier match. The reconstruction is not a captured model request. Keep the raw export private.

**2026-11-26 structural enforcement (post-audit fix).** The hold no longer depends on a model noticing payload warnings. The collector extracts structural risk signals from every parent payload (`payloadRiskSignals`, now shared in `src/backend/services/telegraph/SupplierPaymentEvidence.ts`): a specialist's own `review_required`, an unverifiable subject (`verified: false`), an unavailable upstream source (`available: false`), or a source past its own maximum age. Any signal forces a `review_hold` gate outcome even when both screening envelopes are clean, so a model `proceed` cannot waive it.

Enforcement now runs at two independent layers. **Gate 1** is a report-shape filter: each step's `parentRiskSignals` must be a present, empty array — absent means the payload was never inspected, non-empty means it carried a warning, and both block. **Gate 2** does not trust that field at all: inside `checkStepLineage`, after the `parentResponseHash` binds the report to the exact CRE parent signal, `supplierParentRiskSignals` re-derives sufficiency from `parentSignal.data` itself. For registry miner `7393` it still requires positive subject identity (`legal_name` matching the supplier, active entity status, and `found`). For substituted vendor miner `7310099` it requires the stricter check-row shape: outcome `ok`, verdict `verified`, exact `registered_name`, a non-empty `as_of`, no warning flags, a GLEIF row reporting `found` with `status ACTIVE`, and a sanctions row reporting `no_match` for OFAC SDN/UN. The legacy `7396` shape is still recognized for historical evidence, but unknown miners never qualify. Anything short of the positive shape — including `null`, missing checks, warning flags, an inactive/different legal entity, or a missing sanctions no-match row — yields `CRE parent evidence held` and denies. This is a conservative shape check on the recorded payload, never an inference that a null or absent field means clear, and it is separate from the provider source-version checks above: a structurally clean payload still says nothing about whether the provider's dataset was fresh. Specialist payloads are now passed to governed models complete and untruncated: truncation could cut off exactly the verdict and review fields that mattered, and it made every model arm a joint observation of the same partial evidence. The Nov 24 regression shape (clean envelope, flagged payload) and the new `7310099` acceptance/rejection shapes are covered in `tests/unit/TelegraphDiligence.test.ts`, `tests/unit/SupplierPaymentExecutor.test.ts`, and `tests/unit/SupplierPaymentRehearsal.test.ts`. Because older reports lack the field entirely, they fail closed at review and can never authorize — which is correct, since they cannot prove the payload was inspected.

**Spend boundaries.** The collector's step 2 is only planned when the full gate passes on step-1 evidence alone (`step1.verdict === 'clear'` *and* `gateOutcome(evidence) === null`); a decisive first hold buys no second call and leaves `step2Expected` false. A dry run still prints both planned bodies, but the second is labeled conditional — it is a plan, not a promise. If the first spend reservation fails, the case records `skipped` and sends no model calls at all (baseline and governed legs are both suppressed, materialized as skipped rows). Separately, `--max-governed-input-bytes` (default 16384) is a UTF-8 byte ceiling on the governed request's messages JSON — a size bound, not a token or USD cap and not a baseline limit. The same `modelMessages(prompt)` shape is byte-counted and dispatched, never truncated: an oversized payload turns the case into an `evidence_too_large` hold, suppresses all model I/O for that case, and records the real `review_hold` reason rather than `skipped`. On ordinary first-specialist holds the ungoverned baseline leg still runs so historical model-vs-governed comparisons remain intact. The configured bound is recorded in the report's `execution.maxGovernedInputBytes`.

Before a paid run, rerun `pnpm exec tsx tooling/scripts/agents/supplier-source-preflight.ts --out .artifacts/supplier-source-preflight.json` and require every check to pass. Record the observations with the UTC check time. HTTP 200, a recent report timestamp, or a new miner score is not evidence of source freshness. A count match is not a digest proof, and a match on one file does not validate the other lists or clear the supplier.

The formerly documented catalog-inquiry route is broken: `zkasuran/telegraph-catalog-miners` and the raw YAML URLs for `710637`/`7396` returned 404 on Nov 28. The external ask is therefore preserved as a draft only in [`telegraph-provider-inquiry-draft.md`](./telegraph-provider-inquiry-draft.md); do not post or send it without choosing a route explicitly.

`pnpm exec tsx tooling/scripts/agents/telegraph-diligence.ts --dry-run` now validates the substituted topology without network or spend: step 1 is registry `7393` gated by `7310099` sanctions screening; conditional step 2 is `7310099` vendor-verify gated by `710637` as the supplemental screen. Plan only `registered-clear` with `pnpm telegraph:diligence --dry-run --only registered-clear --max-spend-usd 0.06`. This plans two guarded specialist calls, not a supplier transfer; model costs are separate. If the fresh preflight passes, confirm spending authority and model budget before a single live collection. Keep the original three model arms and unchanged policy, preserve the private report and CRE evidence, and retain any hold or rejection. A devnet rehearsal payee must be separately controlled and pinned; it is not a Siemens wallet or evidence of a commercial payment.

## Manual funding and activation gates

The governed worker has passed hold, crash recovery, and replay on a
local validator. The devnet preflight was read-only and unfunded; there
is no funded devnet receipt.

**2026-11-28 read-only devnet recheck.** The pinned devnet genesis matched,
the canonical USDC mint remained present with the expected token-program
owner and six decimals, and the payer, payee, and both derived token accounts
were absent at context slot `527252557`. The chain-side blocker is therefore
still manual funding, but this recheck does not reduce the provider evidence
freshness, isolated-worker deployment, claims migration, staged-evidence, or
separate funding-approval gates below.

Before activation all of the following must hold:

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
