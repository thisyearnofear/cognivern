import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { SupplierAgentController } from '@backend/modules/api/controllers/SupplierAgentController.js';
import { hasSupplierAssuranceJudgeToken } from '@backend/middleware/supplierAssuranceJudgeToken.js';

function mockResponse() {
  const state = { status: 200, body: undefined as any, chunks: [] as string[], ended: false };
  const res = {
    writableEnded: false,
    destroyed: false,
    status(code: number) {
      state.status = code;
      return this;
    },
    json(body: unknown) {
      state.body = body;
      return this;
    },
    setHeader() {},
    flushHeaders() {},
    write(chunk: string) {
      state.chunks.push(chunk);
      return true;
    },
    end() {
      state.ended = true;
      this.writableEnded = true;
    },
  };
  const events = () =>
    state.chunks
      .filter((chunk) => chunk.startsWith('data: '))
      .map((chunk) => JSON.parse(chunk.slice(6)));
  return { res: res as unknown as Response, state, events };
}

const request = (body: unknown, extra: Record<string, unknown> = {}) =>
  ({
    headers: { 'x-supplier-assurance-judge-token': 'judge-secret' },
    body,
    params: {},
    ...extra,
  }) as unknown as Request;

const toolCall = (name: string, args: unknown) =>
  new Response(
    JSON.stringify({
      choices: [{ message: { tool_calls: [{ function: { name, arguments: JSON.stringify(args) } }] } }],
      usage: { prompt_tokens: 1000, completion_tokens: 100 },
    }),
  );

const registryNotFound = {
  data: {
    status: 'held',
    compliance: { verdict: 'clear', screeningMinerId: '5298' },
    response: { data: { found: false } },
    evidenceBundle: {
      settlement: { status: 'held' },
      evidenceHash: 'ab'.repeat(32),
      costs: { totalUsd: '0.0200' },
    },
  },
};

describe('SupplierAgentController', () => {
  let plan: Response[];
  let purchases: number;

  beforeEach(() => {
    purchases = 0;
    plan = [
      toolCall('check_registry', {
        why: 'identity first',
        searchName: 'Northwind Meridian Components Ltd',
        screenProvider: '5298',
      }),
      toolCall('ask_person', { why: 'need the name', who: 'procurement', question: 'Legal name?' }),
      toolCall('draft_request', { why: 'get the name', to: 'procurement', message: 'Please confirm.' }),
      toolCall('finish', { why: 'still unknown', recommendation: 'hold', reasons: [] }),
    ];
    vi.stubEnv('SUPPLIER_ASSURANCE_JUDGE_TOKEN', 'judge-secret');
    vi.stubEnv('SUPPLIER_ASSURANCE_SERVICE_API_KEY', 'service-key');
    vi.stubEnv('SUPPLIER_AGENT_MODEL_BASE_URL', 'https://planner.invalid/v1');
    vi.stubEnv('SUPPLIER_AGENT_MODEL_API_KEY', 'planner-key');
    vi.stubEnv('SUPPLIER_AGENT_MODEL', 'test-planner');
    vi.stubEnv('SUPPLIER_AGENT_MODEL_INPUT_USD_PER_MTOK', '0.1');
    vi.stubEnv('SUPPLIER_AGENT_MODEL_OUTPUT_USD_PER_MTOK', '0.5');
    vi.stubEnv('DILIGENCE_GROQ_API_KEY', '');
    vi.stubEnv('GROQ_API_KEY', '');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/compliant-call')) {
          purchases += 1;
          return new Response(JSON.stringify(registryNotFound));
        }
        if (url.startsWith('https://planner.invalid')) return plan.shift()!;
        throw new Error(`unexpected fetch ${url}`);
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('streams a run, pauses for a person, resumes once and signs the record', async () => {
    const controller = new SupplierAgentController();
    const first = mockResponse();
    await controller.start(request({ caseId: 'unregistered-supplier' }), first.res);

    const events = first.events();
    expect(events.map((event) => event.type)).toContain('run.interrupted');
    expect(events.map((event) => event.seq)).toEqual(events.map((_, index) => index + 1));
    expect(events.some((event) => event.type === 'run.record')).toBe(false);
    expect(first.state.ended).toBe(true);
    expect(purchases).toBe(1);

    const runId = events[0].runId;
    const second = mockResponse();
    await controller.reply(
      request({ reply: 'Only the invoice name.' }, { params: { runId } }),
      second.res,
    );
    const record = second.events().find((event) => event.type === 'run.record').record;
    expect(record.result).toMatchObject({ decision: 'hold', decidedBy: 'requirements_open' });
    expect(record.personReply).toBe('Only the invoice name.');
    expect(record.execution.supplierPaymentExecuted).toBe(false);
    expect(record.costAccounting.specialistSpendUsd).toBeCloseTo(0.02);
    expect(record.evidenceHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(record)).not.toContain('service-key');
    expect(JSON.stringify(record)).not.toContain('planner-key');

    const again = mockResponse();
    await controller.reply(request({ reply: 'again' }, { params: { runId } }), again.res);
    expect(again.state.status).toBe(404);
  });

  it('refuses a wrong token and buys nothing', async () => {
    const { res, state } = mockResponse();
    await new SupplierAgentController().start(
      { headers: { 'x-supplier-assurance-judge-token': 'wrong' }, body: {} } as unknown as Request,
      res,
    );
    expect(state.status).toBe(401);
    expect(purchases).toBe(0);
  });

  it('stops at the daily run cap', async () => {
    vi.stubEnv('SUPPLIER_AGENT_DAILY_RUN_CAP', '0');
    const { res, state } = mockResponse();
    await new SupplierAgentController().start(request({ caseId: 'unregistered-supplier' }), res);
    expect(state.status).toBe(429);
    expect(purchases).toBe(0);
  });

  it('runs the fixed checklist when no planner model is configured', async () => {
    vi.stubEnv('SUPPLIER_AGENT_MODEL', '');
    const controller = new SupplierAgentController();
    const first = mockResponse();
    await controller.start(request({ caseId: 'unregistered-supplier' }), first.res);
    const runId = first.events()[0].runId;
    const { res, events } = mockResponse();
    await controller.reply(
      request({ reply: 'No.', noInformation: true }, { params: { runId } }),
      res,
    );
    const record = events().find((event) => event.type === 'run.record').record;
    expect(record.agent).toMatchObject({ mode: 'rules', model: null });
    expect(record.result.decision).toBe('hold');
  });

  it('accepts the judge token only on the runner and agent paths', () => {
    const at = (path: string) =>
      hasSupplierAssuranceJudgeToken({
        method: 'POST',
        path,
        headers: { 'x-supplier-assurance-judge-token': 't' },
      } as unknown as Request);
    expect(at('/telegraph/supplier-assurance/agent-runs')).toBe(true);
    expect(at('/telegraph/supplier-assurance/agent-runs/123e4567-e89b-12d3-a456-426614174000/replies')).toBe(true);
    expect(at('/telegraph/compliant-call')).toBe(false);
    expect(at('/telegraph/supplier-assurance/agent-runs/../../compliant-call')).toBe(false);
  });
});
