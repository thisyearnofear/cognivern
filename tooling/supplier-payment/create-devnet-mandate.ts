#!/usr/bin/env tsx
/**
 * Explicit activation helper for the fixed 0.01 USDC devnet rehearsal. Creates
 * one active funded mandate in the worker-private database; it never funds or
 * transfers anything on-chain.
 *
 *   tsx tooling/supplier-payment/create-devnet-mandate.ts --db /path/worker.db --workspace <id> --mandate-id <id>
 */
import fs from 'node:fs';
import path from 'node:path';

function fail(message: string): never {
  throw new Error('supplier mandate rejected: ' + message);
}

function parseArgs(argv: string[]): { dbPath: string; workspaceId: string; mandateId: string } {
  if (argv.length !== 6 || argv[0] !== '--db' || argv[2] !== '--workspace' || argv[4] !== '--mandate-id') {
    fail('usage: create-devnet-mandate --db <absolute-path> --workspace <id> --mandate-id <id>');
  }
  const dbPath = argv[1];
  const workspaceId = argv[3];
  const mandateId = argv[5];
  if (!path.isAbsolute(dbPath) || dbPath !== path.normalize(dbPath)) {
    fail('--db must be a normalized absolute path');
  }
  if (!workspaceId.trim()) fail('--workspace is required');
  if (!mandateId.trim()) fail('--mandate-id is required');
  return { dbPath, workspaceId, mandateId };
}

async function main() {
  const { dbPath, workspaceId, mandateId } = parseArgs(process.argv.slice(2));
  const st = fs.lstatSync(dbPath, { throwIfNoEntry: false });
  if (!st?.isFile() || st.isSymbolicLink()) fail('database must already exist from migrate-devnet-db');
  if ((st.mode & 0o777) !== 0o600) fail('database must be mode 0600');
  process.env.DB_PATH = dbPath;
  const [{ getDb }, { FundedMandateService }] = await Promise.all([
    import('../../src/backend/db/index.js'),
    import('../../src/backend/services/governance/FundedMandateService.js'),
  ]);
  // The worker DB is an isolated activation mirror, not the live backend DB.
  // funded_mandates has a workspace foreign key, so materialize the minimal
  // workspace/operator rows needed for that constraint before creating the
  // fixed 0.01 mandate.
  const now = new Date().toISOString();
  const db = getDb();
  db.prepare(
    `INSERT OR IGNORE INTO users (id, wallet_address, created_at, last_login_at)
     VALUES ('supplier-worker-operator', NULL, ?, ?)`,
  ).run(now, now);
  db.prepare(
    `INSERT OR IGNORE INTO workspaces (id, name, owner_id, tier, created_at, updated_at)
     VALUES (?, 'Supplier worker activation mirror', 'supplier-worker-operator', 'live', ?, ?)`,
  ).run(workspaceId, now, now);
  const expectedBudget = {
    authorizedAmount: '10000',
    allocatedAmount: '10000',
    consumedAmount: '0',
    pendingAmount: '10000',
  };
  let mandate = FundedMandateService.get(workspaceId, mandateId);
  if (mandate) {
    const budget = mandate.budget.byAsset.USDC;
    if (
      mandate.status !== 'active' ||
      JSON.stringify(budget) !== JSON.stringify(expectedBudget)
    ) {
      fail('mandate id already exists with different terms');
    }
  } else {
    // Gate 1 binds the signed envelope to the diligence report's execution
    // mandate, so activation must use that exact id rather than the service's
    // generated random id. Create through the service for validation, then
    // pin the id before any claim can reference it.
    const created = FundedMandateService.create(workspaceId, {
      name: 'Telegraph supplier devnet rehearsal',
      objective: 'One governed 0.01 USDC devnet supplier-payment rehearsal',
      status: 'active',
      budget: { byAsset: { USDC: expectedBudget } },
    });
    db.prepare('UPDATE funded_mandates SET id = ? WHERE id = ? AND workspace_id = ?').run(
      mandateId,
      created.id,
      workspaceId,
    );
    mandate = FundedMandateService.get(workspaceId, mandateId);
  }
  if (!mandate) fail('mandate was not materialized');
  console.log(JSON.stringify({
    mandateId: mandate.id,
    workspaceId: mandate.workspaceId,
    status: mandate.status,
    usdcBaseUnits: mandate.budget.byAsset.USDC,
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'mandate creation failed');
  process.exit(1);
});
