/**
 * Streams supplier-agent runs as server-sent events. The agent chooses which
 * evidence to buy; spend limits and the release verdict are enforced by code.
 */
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import {
  SUPPLIER_DILIGENCE_CASES,
  callRunnerModel,
  runnerModelConfigsFromEnv,
  supplierPrompt,
  type ModelConfig,
} from '@backend/services/telegraph/supplierAssuranceRunner.js';
import { signCreAttestationArtifact } from '@backend/services/telegraph/evidenceSigner.js';
import { sha256CanonicalJson } from '@backend/services/telegraph/stableJson.js';
import { compliantCallExecutor } from '@backend/services/telegraph/agent/executor.js';
import {
  DEFAULT_AGENT_CONFIG,
  newAgentState,
  rulePlanner,
  runSupplierAgent,
  withReply,
} from '@backend/services/telegraph/agent/loop.js';
import { modelPlanner, type PlannerUsage } from '@backend/services/telegraph/agent/planner.js';
import { requirementsOf, summarize } from '@backend/services/telegraph/agent/requirements.js';
import type {
  AgentConfig,
  AgentEvent,
  AgentState,
  SupplierAgentStreamEvent,
} from '@backend/services/telegraph/agent/types.js';
import { createCompliantCall, resolveRunnerAccess } from './supplierAssuranceAccess.js';

const MANDATE_ID = 'telegraph-supplier-diligence';
const PAUSED_TTL_MS = 30 * 60 * 1000;
const MAX_PAUSED_RUNS = 50;
const HEARTBEAT_MS = 10_000;

interface PausedRun {
  state: AgentState;
  events: AgentEvent[];
  usage: PlannerUsage;
  baseline: Promise<Baseline>;
  startedAt: string;
  activeMs: number;
  expiresAt: number;
}

interface Baseline {
  decision: string;
  costUsd: number | null;
}

function agentConfig(): AgentConfig {
  const providers = (process.env.SUPPLIER_AGENT_SCREEN_PROVIDERS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  return {
    ...DEFAULT_AGENT_CONFIG,
    screenProviders: providers.length ? providers : DEFAULT_AGENT_CONFIG.screenProviders,
  };
}

function plannerModel(): ModelConfig | null {
  const env = process.env;
  const baseUrl = env.SUPPLIER_AGENT_MODEL_BASE_URL?.replace(/\/$/, '');
  const apiKey = env.SUPPLIER_AGENT_MODEL_API_KEY;
  const model = env.SUPPLIER_AGENT_MODEL;
  if (!baseUrl || !apiKey || !model) return null;
  const price = (value: string | undefined) => (value ? Number(value) : undefined);
  return {
    label: 'agent',
    baseUrl,
    apiKey,
    model,
    inputUsdPerMtok: price(env.SUPPLIER_AGENT_MODEL_INPUT_USD_PER_MTOK),
    outputUsdPerMtok: price(env.SUPPLIER_AGENT_MODEL_OUTPUT_USD_PER_MTOK),
  };
}

/** The same question put to a model with no evidence or policy, for contrast. */
async function askModelAlone(state: AgentState): Promise<Baseline> {
  const config = runnerModelConfigsFromEnv(process.env)[0];
  if (!config) return { decision: 'unparseable', costUsd: null };
  const outcome = await callRunnerModel(config, supplierPrompt(state.supplier));
  return { decision: outcome.decision, costUsd: outcome.costUsd };
}

export class SupplierAgentController {
  private readonly paused = new Map<string, PausedRun>();
  private day = '';
  private runsToday = 0;

  async start(req: Request, res: Response): Promise<void> {
    const authHeaders = resolveRunnerAccess(req, res);
    if (!authHeaders) return;
    const caseId = typeof req.body?.caseId === 'string' ? req.body.caseId.trim() : '';
    const diligenceCase = SUPPLIER_DILIGENCE_CASES.cases.find((item) => item.id === caseId);
    if (!diligenceCase) {
      res.status(400).json({
        success: false,
        error: 'caseId must be one of the fixed canonical supplier cases',
        allowedCaseIds: SUPPLIER_DILIGENCE_CASES.cases.map((item) => item.id),
      });
      return;
    }
    if (!this.takeDailyRun()) {
      res.status(429).json({ success: false, error: 'The daily agent run limit has been reached' });
      return;
    }
    const state = newAgentState(diligenceCase.id, diligenceCase.supplier);
    if (!plannerModel()) state.mode = 'rules';
    await this.stream(res, authHeaders, randomUUID(), {
      state,
      events: [],
      usage: { promptTokens: 0, completionTokens: 0, calls: 0 },
      baseline: askModelAlone(state),
      startedAt: new Date().toISOString(),
      activeMs: 0,
      expiresAt: 0,
    });
  }

  async reply(req: Request, res: Response): Promise<void> {
    const authHeaders = resolveRunnerAccess(req, res);
    if (!authHeaders) return;
    const runId = String(req.params.runId ?? '');
    const reply = typeof req.body?.reply === 'string' ? req.body.reply.trim() : '';
    const run = this.paused.get(runId);
    if (!run || run.expiresAt < Date.now()) {
      res.status(404).json({ success: false, error: 'This run is no longer waiting for an answer' });
      return;
    }
    if (!reply) {
      res.status(400).json({ success: false, error: 'reply is required' });
      return;
    }
    // Claimed before any await, so one answer resumes a run exactly once.
    this.paused.delete(runId);
    const state = withReply(run.state, reply, req.body?.noInformation === true);
    await this.stream(res, authHeaders, runId, { ...run, state });
  }

  private takeDailyRun(): boolean {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== this.day) {
      this.day = today;
      this.runsToday = 0;
    }
    const cap = Number(process.env.SUPPLIER_AGENT_DAILY_RUN_CAP ?? 40);
    if (this.runsToday >= cap) return false;
    this.runsToday += 1;
    return true;
  }

  private async stream(
    res: Response,
    authHeaders: Record<string, string>,
    runId: string,
    run: PausedRun,
  ): Promise<void> {
    res.setHeader('content-type', 'text/event-stream');
    // no-transform keeps the compression middleware from buffering the stream.
    res.setHeader('cache-control', 'no-store, no-transform');
    res.setHeader('x-accel-buffering', 'no');
    res.flushHeaders?.();
    let seq = 0;
    const send = (event: SupplierAgentStreamEvent) => {
      if (res.writableEnded || res.destroyed) return;
      res.write(`data: ${JSON.stringify({ runId, seq: ++seq, at: Date.now(), ...event })}\n\n`);
    };
    const heartbeat = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) res.write(': working\n\n');
    }, HEARTBEAT_MS);

    const startedMs = Date.now();
    try {
      const config = agentConfig();
      const model = plannerModel();
      if (run.state.turns === 0) {
        void run.baseline.then((baseline) =>
          send({ type: 'baseline', decision: baseline.decision }),
        );
      }
      const outcome = await runSupplierAgent({
        state: run.state,
        planner: model ? modelPlanner(model, { usage: run.usage }) : rulePlanner,
        executor: compliantCallExecutor({
          compliantCall: createCompliantCall(authHeaders, `supplier-agent-${runId}`),
          mandateId: MANDATE_ID,
        }),
        config,
        emit: (event) => {
          run.events.push(event);
          send(event);
        },
      });
      const activeMs = run.activeMs + Date.now() - startedMs;
      if (outcome.status === 'waiting') {
        this.hold(runId, { ...run, state: outcome.state, activeMs });
        return;
      }
      const baseline = await run.baseline;
      send({
        type: 'run.record',
        record: await this.record(run, outcome, baseline, activeMs, config, model),
      });
    } catch (error) {
      send({
        type: 'run.failed',
        error: error instanceof Error ? error.message.slice(0, 300) : 'agent run failed',
      });
    } finally {
      clearInterval(heartbeat);
      res.end();
    }
  }

  private hold(runId: string, run: PausedRun): void {
    const now = Date.now();
    for (const [id, paused] of this.paused) {
      if (paused.expiresAt < now || this.paused.size >= MAX_PAUSED_RUNS) this.paused.delete(id);
    }
    this.paused.set(runId, { ...run, expiresAt: now + PAUSED_TTL_MS });
  }

  private async record(
    run: PausedRun,
    outcome: Extract<Awaited<ReturnType<typeof runSupplierAgent>>, { status: 'finished' }>,
    baseline: Baseline,
    durationMs: number,
    config: AgentConfig,
    model: ModelConfig | null,
  ) {
    const { state, result, reasons } = outcome;
    const usage = run.usage;
    const plannerCostUsd =
      model?.inputUsdPerMtok !== undefined && model.outputUsdPerMtok !== undefined
        ? (usage.promptTokens * model.inputUsdPerMtok +
            usage.completionTokens * model.outputUsdPerMtok) /
          1_000_000
        : null;
    const body = {
      artifactType: 'supplier_agent_run',
      schema: 'cognivern.supplier-agent-run.v1',
      generatedAt: run.startedAt,
      durationMs,
      case: { id: state.caseId, supplier: state.supplier },
      agent: { mode: state.mode, model: model?.model ?? null, turns: state.turns, config },
      events: run.events,
      checks: state.checks.map((check) => {
        const { parentResponse, ...step } = check.step;
        return {
          ...summarize(check),
          step,
          parentResponseHash:
            parentResponse === undefined ? undefined : sha256CanonicalJson(parentResponse),
        };
      }),
      requirements: requirementsOf(state.checks),
      question: state.question,
      personReply: state.reply,
      draft: state.draft,
      result: { ...result, reasons },
      modelAlone: { decision: baseline.decision },
      costAccounting: {
        specialistSpendUsd: state.spentUsd,
        modelCostUsd: (plannerCostUsd ?? 0) + (baseline.costUsd ?? 0),
        totalMeasuredUsd: state.spentUsd + (plannerCostUsd ?? 0) + (baseline.costUsd ?? 0),
        coverage:
          plannerCostUsd !== null && baseline.costUsd !== null ? 'all_priced' : 'incomplete',
      },
      execution: { canonicalCaseOnly: true, supplierPaymentExecuted: false },
      boundaries: [
        'fixed canonical case; arbitrary supplier input is not accepted',
        'the agent can buy bounded test-network evidence; it cannot pay the supplier',
        'only the release policy can clear a payment; the model cannot override it',
        'a matching hash does not show provider truth, legal identity or signer trust',
      ],
    };
    const evidenceHash = sha256CanonicalJson(body);
    const attestation = await signCreAttestationArtifact({
      type: 'telegraph.supplier_agent_run',
      data: {
        artifactType: body.artifactType,
        evidenceHash,
        caseId: state.caseId,
        finalDecision: result.decision,
        decidedBy: result.decidedBy,
        supplierPaymentExecuted: false,
      },
    });
    return { ...body, evidenceHash, attestation };
  }
}
