#!/usr/bin/env tsx
/**
 * Export the exact CRE runs required by the supplier-payment worker from a
 * copied JSONL ledger. The input is never mutated. The output is a minimal
 * read-only worker snapshot, written no-clobber with mode 0600 beneath a
 * 0700 parent.
 *
 *   tsx tooling/supplier-payment/export-cre-snapshot.ts \
 *     --input /path/cre-runs.jsonl --out /private/cre.jsonl \
 *     --run <screening-run-id> --run <parent-run-id> [--run <id>...]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

function fail(message: string): never {
  throw new Error(`supplier CRE snapshot rejected: ${message}`);
}

function parseArgs(argv: string[]): { input: string; out: string; runIds: string[] } {
  let input: string | undefined;
  let out: string | undefined;
  const runIds: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!['--input', '--out', '--run'].includes(key)) fail(`unknown flag ${key}`);
    if (!value || value.startsWith('--')) fail(`${key} requires one value`);
    if (key === '--input') {
      if (input) fail('duplicate --input');
      input = value;
    } else if (key === '--out') {
      if (out) fail('duplicate --out');
      out = value;
    } else {
      runIds.push(value);
    }
    i++;
  }
  if (!input || !out || runIds.length === 0) {
    fail('usage: export-cre-snapshot --input <jsonl> --out <jsonl> --run <id> [--run <id>...]');
  }
  for (const [name, p] of [['input', input], ['out', out]] as const) {
    if (!path.isAbsolute(p) || p !== path.normalize(p)) fail(`${name} must be a normalized absolute path`);
  }
  if (new Set(runIds).size !== runIds.length) fail('duplicate run id');
  return { input, out, runIds };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function main() {
  const { input, out, runIds } = parseArgs(process.argv.slice(2));
  const inStat = fs.lstatSync(input, { throwIfNoEntry: false });
  if (!inStat?.isFile() || inStat.isSymbolicLink()) fail('input must be a regular non-symlink file');
  const outStat = fs.lstatSync(out, { throwIfNoEntry: false });
  if (outStat) fail('output already exists — choose a fresh snapshot path');
  const parent = path.dirname(out);
  const parentStat = fs.lstatSync(parent, { throwIfNoEntry: false });
  if (!parentStat?.isDirectory() || parentStat.isSymbolicLink()) fail('output parent must be a real directory');
  if ((parentStat.mode & 0o777) !== 0o700) fail('output parent must be mode 0700');

  // Match JsonlCreRunPersistence semantics: the last occurrence of a runId
  // wins, regardless of where it appeared in the append-only file.
  const latest = new Map<string, Record<string, unknown>>();
  let lines = 0;
  for (const line of fs.readFileSync(input, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    lines++;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      fail(`input line ${lines} is not valid JSON`);
    }
    if (!isRecord(parsed) || typeof parsed.runId !== 'string' || !Array.isArray(parsed.artifacts)) {
      fail(`input line ${lines} is not a CRE run record`);
    }
    latest.delete(parsed.runId);
    latest.set(parsed.runId, parsed);
  }

  const missing = runIds.filter((id) => !latest.has(id));
  if (missing.length) fail(`missing required run ids: ${missing.join(',')}`);
  const selected = runIds.map((id) => latest.get(id)!);
  for (const run of selected) {
    if (typeof run.startedAt !== 'string' || typeof run.projectId !== 'string') {
      fail(`run ${String(run.runId)} lacks required CRE metadata`);
    }
    const signals = (run.artifacts as unknown[]).filter(
      (artifact) => isRecord(artifact) && artifact.type === 'telegraph.signal',
    );
    if (signals.length !== 1) fail(`run ${String(run.runId)} does not carry exactly one telegraph.signal artifact`);
  }

  const content = `${selected.map((run) => JSON.stringify(run)).join('\n')}\n`;
  const fd = fs.openSync(out, 'wx', 0o600);
  try {
    fs.writeFileSync(fd, content);
  } finally {
    fs.closeSync(fd);
  }
  fs.chmodSync(out, 0o600);
  console.log(JSON.stringify({
    out,
    runIds,
    inputLines: lines,
    bytes: Buffer.byteLength(content),
    sha256: createHash('sha256').update(content).digest('hex'),
  }));
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'CRE snapshot export failed');
  process.exit(1);
}
