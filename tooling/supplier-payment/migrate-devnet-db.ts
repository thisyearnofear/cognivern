#!/usr/bin/env tsx
/**
 * Explicit devnet worker database migration. Creates the ordinary backend
 * schema plus supplier_payment_claims in the config-pinned private database.
 * The worker itself never performs this step.
 *
 *   tsx tooling/supplier-payment/migrate-devnet-db.ts --db /path/worker.db
 */
import fs from 'node:fs';
import path from 'node:path';

function fail(message: string): never {
  throw new Error(`supplier migration rejected: ${message}`);
}

function parseArgs(argv: string[]): { dbPath: string } {
  if (argv.length !== 2 || argv[0] !== '--db') fail('usage: migrate-devnet-db --db <absolute-path>');
  const dbPath = argv[1];
  if (!path.isAbsolute(dbPath) || dbPath !== path.normalize(dbPath)) {
    fail('--db must be a normalized absolute path');
  }
  return { dbPath };
}

function checkPrivateParent(filePath: string): void {
  const dir = path.dirname(filePath);
  const st = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!st?.isDirectory() || st.isSymbolicLink()) fail('database parent must be a real directory');
  if ((st.mode & 0o777) !== 0o700) fail('database parent must be mode 0700');
}

async function main() {
  const { dbPath } = parseArgs(process.argv.slice(2));
  checkPrivateParent(dbPath);
  process.env.DB_PATH = dbPath;
  const [{ getDb }, { initSupplierPaymentClaims }] = await Promise.all([
    import('../../src/backend/db/index.js'),
    import('../../src/backend/services/telegraph/SupplierPaymentStore.js'),
  ]);
  const db = getDb();
  initSupplierPaymentClaims(db);
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='supplier_payment_claims'")
    .get();
  if (!row) fail('supplier_payment_claims was not created');
  db.close();
  fs.chmodSync(dbPath, 0o600);
  console.log(JSON.stringify({ migrated: true, dbPath, table: 'supplier_payment_claims' }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'migration failed');
  process.exit(1);
});
