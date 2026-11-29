#!/usr/bin/env tsx
/**
 * Operator-side devnet envelope signer. The Ed25519 issuer key is distinct
 * from the Solana payment signer. This tool writes the signed envelope and
 * prints public metadata only; it never prints key material.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createPrivateKey, sign as cryptoSign, randomUUID } from 'node:crypto';
import { isAddress } from '@solana/kit';
import {
  canonicalJson,
  sha256CanonicalJson,
} from '../../src/backend/services/telegraph/stableJson.js';
import { DEVNET_SCHEMA } from '../../src/backend/services/telegraph/SupplierPaymentAuthorization.js';

const MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';

function fail(message: string): never {
  throw new Error('supplier envelope rejected: ' + message);
}

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!key.startsWith('--') || !value || value.startsWith('--')) fail('every flag requires one value');
    if (out[key]) fail(`duplicate flag ${key}`);
    out[key] = value;
  }
  return out;
}

function required(args: Record<string, string>, key: string): string {
  const value = args[key];
  if (!value?.trim()) fail(`${key} is required`);
  return value;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const reportPath = required(args, '--report');
  const keyPath = required(args, '--issuer-private-key');
  const outPath = required(args, '--out');
  const workspaceId = required(args, '--workspace');
  const mandateId = required(args, '--mandate');
  const caseId = required(args, '--case');
  const payee = required(args, '--payee');
  if (!isAddress(payee)) fail('--payee is not a valid Solana address');
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8')) as Record<string, unknown>;
  const cases = report.cases as Record<string, unknown>[] | undefined;
  const diligenceCase = cases?.find((row) => row.id === caseId) ?? cases?.[0];
  if (!diligenceCase?.supplier) fail('report does not contain the case supplier');
  const privatePem = fs.readFileSync(keyPath, 'utf8');
  if (!privatePem.includes('PRIVATE KEY')) fail('--issuer-private-key must be a private key PEM');
  const privateKey = createPrivateKey({ key: privatePem, format: 'pem' });
  if (privateKey.asymmetricKeyType !== 'ed25519') fail('issuer key must be Ed25519');
  const now = Date.now();
  const body = {
    schema: DEVNET_SCHEMA,
    workspaceId,
    mandateId,
    caseId,
    subjectHash: sha256CanonicalJson(diligenceCase.supplier),
    reportHash: sha256CanonicalJson(report),
    cluster: 'devnet',
    mint: MINT,
    payee,
    amountBaseUnits: '10000',
    intentId: args['--intent-id'] ?? `supplier-devnet-${randomUUID()}`,
    expiresAt: new Date(now + Number(args['--expires-seconds'] ?? '3600') * 1000).toISOString(),
  };
  const signature = cryptoSign(null, Buffer.from(canonicalJson(body), 'utf8'), privateKey).toString('base64');
  const envelope = { body, signature };
  fs.mkdirSync(path.dirname(outPath), { recursive: true, mode: 0o700 });
  fs.writeFileSync(outPath, `${JSON.stringify(envelope, null, 2)}\n`, { mode: 0o600 });
  console.log(JSON.stringify({
    outPath,
    reportHash: body.reportHash,
    subjectHash: body.subjectHash,
    intentId: body.intentId,
    expiresAt: body.expiresAt,
  }));
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'signing failed');
  process.exit(1);
}
