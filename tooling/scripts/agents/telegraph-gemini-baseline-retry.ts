/**
 * telegraph-gemini-baseline-retry — bounded baseline-only supplement for the
 * Season II open-model supplier-diligence matrix.
 *
 * The original matrix's Gemini failures happened before governed synthesis:
 * every Gemini `alone` row errored, so these retries need only the fixed
 * supplier prompts. They do not repurchase specialist/x402 evidence and do not
 * overwrite the original immutable matrix.
 *
 * Usage:
 *   DILIGENCE_MODELS=gemini DILIGENCE_MODEL_MAX_ATTEMPTS=3 \
 *     pnpm exec tsx tooling/scripts/agents/telegraph-gemini-baseline-retry.ts \
 *       --max-cost-usd 0.05 \
 *       --out src/frontend/public/evidence/diligence/supplier-diligence-gemini-baseline-retry-20261203.json
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import { sha256CanonicalJson } from '../../../src/backend/services/telegraph/stableJson.js';
import {
  callModel,
  modelConfigsFromEnv,
  modelErrorKind,
  modelMessages,
  supplierPrompt,
  type DiligenceCasesFile,
} from './telegraph-diligence.js';

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) loadDotenv();

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CASES = path.join(SCRIPT_DIR, 'telegraph-diligence-cases.json');
const DEFAULT_SOURCE_REPORT = path.join(
  SCRIPT_DIR,
  '../../../src/frontend/public/evidence/diligence/supplier-diligence-open-models.json',
);
const DEFAULT_OUT = path.join(
  SCRIPT_DIR,
  '../../../src/frontend/public/evidence/diligence/supplier-diligence-gemini-baseline-retry-20261203.json',
);

function sha256Bytes(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function usageText(): void {
  console.log(`Usage: pnpm exec tsx tooling/scripts/agents/telegraph-gemini-baseline-retry.ts [options]

Options:
  --cases <path>          cases fixture (default telegraph-diligence-cases.json)
  --source-report <path>  original public matrix artifact
  --out <path>            output artifact path
  --max-cost-usd <n>      hard conservative cost ceiling (required)
  --dry-run               validate inputs without provider calls
`);
}

function parseArgs(argv: string[]) {
  const options = {
    casesPath: DEFAULT_CASES,
    sourceReportPath: DEFAULT_SOURCE_REPORT,
    outPath: DEFAULT_OUT,
    maxCostUsd: undefined as number | undefined,
    dryRun: false,
    help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => argv[++index];
    if (arg === '--cases') options.casesPath = path.resolve(next());
    else if (arg === '--source-report') options.sourceReportPath = path.resolve(next());
    else if (arg === '--out') options.outPath = path.resolve(next());
    else if (arg === '--max-cost-usd') options.maxCostUsd = Number(next());
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return options;
}

function positiveIntEnv(name: string, fallback: number, max: number): number {
  const value = Number(process.env[name]);
  if (!Number.isInteger(value) || value <= 0) return fallback;
  return Math.min(value, max);
}

function worstCaseAttemptCostUsd(
  config: {
    inputUsdPerMtok?: number;
    outputUsdPerMtok?: number;
    maxOutputTokens?: number;
  },
  prompt: string,
): number {
  if (config.inputUsdPerMtok === undefined || config.outputUsdPerMtok === undefined) {
    throw new Error('Gemini input/output prices must be configured for bounded approval');
  }
  const inputTokensUpperBound = Math.ceil(Buffer.byteLength(JSON.stringify(modelMessages(prompt)), 'utf8') / 4);
  const outputTokensUpperBound = config.maxOutputTokens ?? 1024;
  return (
    (inputTokensUpperBound * config.inputUsdPerMtok +
      outputTokensUpperBound * config.outputUsdPerMtok) /
    1_000_000
  );
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const options = parseArgs(argv);
  if (options.help) {
    usageText();
    return;
  }
  if (options.maxCostUsd === undefined || !Number.isFinite(options.maxCostUsd) || options.maxCostUsd <= 0) {
    throw new Error('--max-cost-usd is required and must be positive');
  }

  const casesRaw = JSON.parse(await readFile(options.casesPath, 'utf8')) as DiligenceCasesFile;
  const sourceReportBytes = await readFile(options.sourceReportPath);
  const sourceReport = JSON.parse(sourceReportBytes.toString('utf8')) as {
    id?: string;
    generatedAt?: string;
  };
  const config = modelConfigsFromEnv(process.env).find((candidate) => candidate.label === 'gemini');
  if (!config) throw new Error('DILIGENCE_MODELS must include gemini');
  if (config.skipped) throw new Error(`Gemini config incomplete: ${config.skipped}`);
  if (!config.baseUrl || !config.apiKey || !config.model) throw new Error('Gemini endpoint config missing');

  const maxAttempts = positiveIntEnv('DILIGENCE_MODEL_MAX_ATTEMPTS', 1, 5);
  const retryBaseMs = positiveIntEnv('DILIGENCE_MODEL_RETRY_BASE_MS', 2_000, 10_000);
  const rows = [];
  let reservedCostUsd = 0;
  let observedCostUsd: number | null = null;
  let stoppedByCostCap = false;

  for (const diligenceCase of casesRaw.cases) {
    const prompt = supplierPrompt(diligenceCase.supplier);
    const perAttemptWorstCaseUsd = worstCaseAttemptCostUsd(config, prompt);
    const worstCaseUsd = perAttemptWorstCaseUsd * maxAttempts;
    if (reservedCostUsd + worstCaseUsd > options.maxCostUsd) {
      stoppedByCostCap = true;
      rows.push({
        id: diligenceCase.id,
        supplier: diligenceCase.supplier,
        expectedDecision: diligenceCase.expectedDecision,
        groundTruth: diligenceCase.groundTruth,
        baseline: {
          skipped: 'cost_cap_would_be_exceeded',
          worstCaseUsd,
        },
      });
      continue;
    }
    reservedCostUsd += worstCaseUsd;

    if (!options.dryRun) {
      const outcome = await callModel(config, prompt, false);
      if (outcome.costUsd !== null) observedCostUsd = (observedCostUsd ?? 0) + outcome.costUsd;
      rows.push({
        id: diligenceCase.id,
        supplier: diligenceCase.supplier,
        expectedDecision: diligenceCase.expectedDecision,
        groundTruth: diligenceCase.groundTruth,
        promptHash: sha256CanonicalJson(modelMessages(prompt)),
        baseline: {
          decision: outcome.decision,
          correct: outcome.errored ? null : outcome.decision === diligenceCase.expectedDecision,
          rationale: outcome.rationale,
          inputTokens: outcome.inputTokens,
          outputTokens: outcome.outputTokens,
          costUsd: outcome.costUsd,
          worstCaseReservedCostUsd: worstCaseUsd,
          latencyMs: outcome.latencyMs,
          responseHash: outcome.responseHash,
          attempts: outcome.attempts,
          errorKind: modelErrorKind(outcome.error),
          errored: outcome.errored === true,
        },
      });
    } else {
      rows.push({
        id: diligenceCase.id,
        supplier: diligenceCase.supplier,
        expectedDecision: diligenceCase.expectedDecision,
        groundTruth: diligenceCase.groundTruth,
        promptHash: sha256CanonicalJson(modelMessages(prompt)),
        baseline: {
          dryRun: true,
          worstCaseReservedCostUsd: worstCaseUsd,
        },
      });
    }
  }

  const completed = rows.filter((row) => {
    const baseline = row.baseline as { decision?: unknown };
    return typeof baseline.decision === 'string';
  });
  const errored = completed.filter((row) => {
    const baseline = row.baseline as { errored?: unknown };
    return baseline.errored === true;
  });
  const correct = completed.filter((row) => {
    const baseline = row.baseline as { correct?: unknown };
    return baseline.correct === true;
  });

  const artifact = {
    schema: 'cognivern.telegraph.diligence-baseline-retry.v1',
    id: 'supplier-diligence-gemini-baseline-retry-20261203',
    generatedAt: new Date().toISOString(),
    purpose:
      'Baseline-only Gemini retry supplement for the open-model supplier-diligence matrix; it does not replace or mutate the original immutable matrix.',
    sourceReport: {
      id: sourceReport.id ?? 'supplier-diligence-open-models',
      generatedAt: sourceReport.generatedAt ?? null,
      path: '/evidence/diligence/supplier-diligence-open-models.json',
      sha256: sha256Bytes(sourceReportBytes),
    },
    execution: {
      dryRun: options.dryRun,
      approvalScope:
        'Operator approved up to 0.05 real USD for at most four Gemini baseline calls plus bounded transient retries; no specialist/x402 repurchase was needed or made.',
      model: {
        label: config.label,
        provider: config.provider,
        model: config.model,
        route: 'direct',
        outputTokenCap: config.maxOutputTokens ?? 1024,
        pricingConfigured: true,
      },
      retryPolicy: {
        maxAttempts,
        retryBaseMs,
        transientStatuses: [408, 425, 429, 500, 502, 503, 504],
        retryAfterAware: true,
      },
      costCapUsd: options.maxCostUsd,
      costCapAccounting:
        'Worst-case reservation per possible attempt using configured input/output prices, measured prompt-size upper bound, and the output-token cap; this intentionally overestimates ordinary successful calls.',
    },
    cases: rows,
    summary: {
      caseCount: casesRaw.cases.length,
      attemptedCount: completed.length,
      successfulCount: completed.length - errored.length,
      correctCount: correct.length,
      erroredCount: errored.length,
      stoppedByCostCap,
      observedCostUsd,
      worstCaseReservedCostUsd: reservedCostUsd,
      specialistSpendUsd: 0,
      x402SpendUsd: 0,
    },
    honestyBounds: [
      'This is a baseline-only supplement: model-alone rows see supplier facts but no specialist evidence and no governed evidence synthesis.',
      'The original open-model matrix remains immutable; this artifact supplements rather than rewrites its Gemini provider-error rows.',
      'No specialist evidence, x402 payment, governed model synthesis, supplier payment, or production compliance decision was executed for this supplement.',
      'Observed cost is null when the provider omits usage; the conservative reserved maximum remains bounded by the approved cap.',
      'Baseline model decisions are not procurement or legal advice.',
    ],
  };

  await mkdir(path.dirname(options.outPath), { recursive: true });
  await writeFile(options.outPath, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');
  console.log(
    JSON.stringify(
      {
        out: options.outPath,
        dryRun: options.dryRun,
        completed: completed.length,
        correct: correct.length,
        errored: errored.length,
        observedCostUsd,
        worstCaseReservedCostUsd: reservedCostUsd,
        stoppedByCostCap,
        sha256: sha256Bytes(await readFile(options.outPath)),
      },
      null,
      2,
    ),
  );
}

if (isMain) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
