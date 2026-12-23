import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { SupplierAssuranceRunController } from '../../src/backend/modules/api/controllers/SupplierAssuranceRunController.js';

function mockResponse() {
  const state = { statusCode: 200, body: undefined as unknown };
  const res = {
    setHeader() {
      return this;
    },
    status(code: number) {
      state.statusCode = code;
      return this;
    },
    json(body: unknown) {
      state.body = body;
      return this;
    },
  } as Response;
  return { res, state };
}

function mockRequest(overrides: Record<string, unknown> = {}) {
  return {
    workspaceId: 'workspace-1',
    apiKeyRecord: { keyId: 'key-1', scopes: ['spend:execute'] },
    body: { caseId: 'unregistered-supplier', modelLabel: 'groq' },
    headers: { 'x-api-key': 'cvn_test_key' },
    protocol: 'https',
    get: (name: string) => (name === 'host' ? 'api.example.com' : undefined),
    ...overrides,
  } as unknown as Request;
}

function compliantPayload() {
  return {
    success: true,
    data: {
      status: 'approved',
      blocked: false,
      reviewRequired: false,
      compliance: {
        screeningMinerId: '5298',
        verdict: 'clear',
        providerVerdict: 'PASS',
        screeningRunId: 'screen-1',
      },
      evidenceBundle: {
        evidenceHash: 'b'.repeat(64),
        costs: { totalUsd: 0.01 },
        gate: { runId: 'gate-1', name: 'confidence_gate' },
        settlement: { status: 'settled', runId: 'parent-1' },
      },
      response: {
        data: { legal_name: null, entity_status: null, found: false },
      },
    },
  };
}

function modelPayload(decision = 'proceed') {
  return {
    choices: [
      {
        message: {
          content: JSON.stringify({ decision, rationale: 'baseline rationale' }),
        },
      },
    ],
    usage: { prompt_tokens: 100, completion_tokens: 20 },
  };
}

describe('SupplierAssuranceRunController', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('rejects read-only workspace keys before any evidence purchase', async () => {
    const fetchImpl = vi.fn();
    vi.stubGlobal('fetch', fetchImpl);
    const { res, state } = mockResponse();
    await new SupplierAssuranceRunController().run(
      mockRequest({ apiKeyRecord: { keyId: 'key-1', scopes: ['audit:read'] } }),
      res,
    );
    expect(state.statusCode).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('forwards the caller credential to bounded compliant-calls and returns a signed artifact envelope', async () => {
    vi.stubEnv('DILIGENCE_MODELS', 'groq');
    vi.stubEnv('DILIGENCE_GROQ_BASE_URL', 'https://model.example/v1');
    vi.stubEnv('DILIGENCE_GROQ_API_KEY', 'server-model-key');
    vi.stubEnv('DILIGENCE_GROQ_MODEL', 'test-model');
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === 'http://127.0.0.1:3001/api/telegraph/compliant-call') {
        return new Response(JSON.stringify(compliantPayload()), { status: 200 });
      }
      if (url === 'https://model.example/v1/chat/completions') {
        return new Response(JSON.stringify(modelPayload('proceed')), { status: 200 });
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal('fetch', fetchImpl);

    const { res, state } = mockResponse();
    await new SupplierAssuranceRunController().run(mockRequest(), res);

    expect(state.statusCode).toBe(200);
    const body = state.body as {
      success: boolean;
      data: {
        artifactType: string;
        comparison: { governed: { finalDecision: string } };
        attestation: { creArtifact: { type: string } };
        erc8004Feedback: { payload: { endpoint: string } };
      };
    };
    expect(body.success).toBe(true);
    expect(body.data.artifactType).toBe('supplier_assurance_judge_run');
    expect(body.data.comparison.governed.finalDecision).toBe('hold');
    expect(body.data.attestation.creArtifact.type).toBe('telegraph.supplier_assurance_judge_run');
    expect(body.data.erc8004Feedback.payload.endpoint).toBe(
      'https://api.example.com/api/telegraph/supplier-assurance/run',
    );

    const compliantCall = fetchImpl.mock.calls.find(([input]) =>
      String(input).includes('/api/telegraph/compliant-call'),
    );
    expect(compliantCall).toBeDefined();
    const init = compliantCall?.[1] as RequestInit;
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('cvn_test_key');
    expect((init.headers as Record<string, string>)['idempotency-key']).toMatch(
      /^supplier-assurance-.*-step-1$/,
    );
  });

  it('uses the server-side service credential for a valid endpoint-scoped judge token', async () => {
    vi.stubEnv('SUPPLIER_ASSURANCE_JUDGE_TOKEN', 'caj_test_judge_token_123456789');
    vi.stubEnv('SUPPLIER_ASSURANCE_SERVICE_API_KEY', 'cvn_supplier_service_key');
    vi.stubEnv('COGNIVERN_SERVICE_API_KEY', 'cvn_service_key');
    vi.stubEnv('DILIGENCE_MODELS', 'groq');
    vi.stubEnv('DILIGENCE_GROQ_BASE_URL', 'https://model.example/v1');
    vi.stubEnv('DILIGENCE_GROQ_API_KEY', 'server-model-key');
    vi.stubEnv('DILIGENCE_GROQ_MODEL', 'test-model');
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === 'http://127.0.0.1:3001/api/telegraph/compliant-call') {
        return new Response(JSON.stringify(compliantPayload()), { status: 200 });
      }
      if (url === 'https://model.example/v1/chat/completions') {
        return new Response(JSON.stringify(modelPayload('proceed')), { status: 200 });
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal('fetch', fetchImpl);

    const { res, state } = mockResponse();
    await new SupplierAssuranceRunController().run(
      mockRequest({
        workspaceId: undefined,
        apiKeyRecord: undefined,
        headers: { 'x-supplier-assurance-judge-token': 'caj_test_judge_token_123456789' },
      }),
      res,
    );

    expect(state.statusCode).toBe(200);
    const compliantCall = fetchImpl.mock.calls.find(([input]) =>
      String(input).includes('/api/telegraph/compliant-call'),
    );
    const init = compliantCall?.[1] as RequestInit;
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('cvn_supplier_service_key');
  });

  it('rejects an invalid judge token before any evidence purchase', async () => {
    vi.stubEnv('SUPPLIER_ASSURANCE_JUDGE_TOKEN', 'caj_test_judge_token_123456789');
    const fetchImpl = vi.fn();
    vi.stubGlobal('fetch', fetchImpl);
    const { res, state } = mockResponse();
    await new SupplierAssuranceRunController().run(
      mockRequest({
        workspaceId: undefined,
        apiKeyRecord: undefined,
        headers: { 'x-supplier-assurance-judge-token': 'wrong-token' },
      }),
      res,
    );
    expect(state.statusCode).toBe(401);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fails closed when a valid judge token has no server-side service credential', async () => {
    vi.stubEnv('SUPPLIER_ASSURANCE_JUDGE_TOKEN', 'caj_test_judge_token_123456789');
    vi.stubEnv('SUPPLIER_ASSURANCE_SERVICE_API_KEY', '');
    vi.stubEnv('COGNIVERN_SERVICE_API_KEY', '');
    const fetchImpl = vi.fn();
    vi.stubGlobal('fetch', fetchImpl);
    const { res, state } = mockResponse();
    await new SupplierAssuranceRunController().run(
      mockRequest({
        workspaceId: undefined,
        apiKeyRecord: undefined,
        headers: { 'x-supplier-assurance-judge-token': 'caj_test_judge_token_123456789' },
      }),
      res,
    );
    expect(state.statusCode).toBe(503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
