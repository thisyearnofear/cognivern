import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  SUPPLIER_DILIGENCE_CASES,
  compliantCallBody,
  fillParams,
  gateOutcome,
  parseDecision,
  runSupplierAssuranceWorkflow,
  runnerModelConfigsFromEnv,
  type JsonObject,
  type StepEvidence,
} from '../../src/backend/services/telegraph/supplierAssuranceRunner.js';
import { compliantCallBody as benchmarkCompliantCallBody } from '../../tooling/scripts/agents/telegraph-diligence.js';

const supplier = {
  name: 'Northwind Meridian Components Ltd',
  type: 'entity' as const,
  country: 'HK',
  paymentUsd: 48000,
  paymentRail: 'SWIFT wire',
};

function step(overrides: Partial<StepEvidence> = {}): StepEvidence {
  return {
    step: 1,
    screenMinerId: '5298',
    verdict: 'clear',
    status: 'approved',
    blocked: false,
    reviewRequired: false,
    parentPurchased: true,
    parentRiskSignals: [],
    evidenceHash: 'a'.repeat(64),
    ...overrides,
  };
}

function compliantResponse(params: {
  verdict: string;
  payload?: unknown;
  costUsd?: number;
  screenMinerId?: string;
  screeningRunId?: string;
  parentRunId?: string;
}) {
  return {
    success: true,
    data: {
      status: 'approved',
      blocked: false,
      reviewRequired: false,
      compliance: {
        screeningMinerId: params.screenMinerId ?? '5298',
        verdict: params.verdict,
        providerVerdict: params.verdict === 'hit' ? 'BLOCK' : 'PASS',
        screeningRunId: params.screeningRunId ?? 'screen-1',
      },
      evidenceBundle: {
        evidenceHash: 'b'.repeat(64),
        costs: { totalUsd: params.costUsd ?? 0.01 },
        gate: { runId: 'gate-1', name: 'confidence_gate' },
        settlement: {
          status: params.payload === undefined ? 'skipped' : 'settled',
          runId: params.parentRunId ?? 'parent-1',
        },
      },
      response: params.payload === undefined ? undefined : { data: params.payload },
    },
  };
}

function registryClearPayload(name: string) {
  return {
    legal_name: name,
    entity_status: 'active',
    found: true,
  };
}

function vendorClearPayload(name: string) {
  const source = {
    available: true,
    match: false,
    age_seconds: 10,
    max_age_seconds: 100,
  };
  return {
    legal_name: name,
    entity_status: 'active',
    verified: true,
    verdict: 'verified',
    review_required: false,
    sanctions: {
      ...source,
      non_sdn: source,
    },
  };
}

function modelEnv() {
  return {
    DILIGENCE_MODELS: 'groq',
    DILIGENCE_GROQ_BASE_URL: 'https://model.example/v1',
    DILIGENCE_GROQ_API_KEY: 'test-key',
    DILIGENCE_GROQ_MODEL: 'test-model',
    DILIGENCE_GROQ_INPUT_USD_PER_MTOK: '1',
    DILIGENCE_GROQ_OUTPUT_USD_PER_MTOK: '2',
  };
}

function modelFetch(decisions: string[]) {
  return vi.fn(async () => {
    const decision = decisions.shift() ?? 'hold';
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({ decision, rationale: `${decision} rationale` }),
            },
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 20 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as unknown as typeof fetch;
}

describe('canonical fixture consistency', () => {
  it('matches the CLI benchmark fixture and compliant-call shape', () => {
    const benchmarkFixture = JSON.parse(
      readFileSync('tooling/scripts/agents/telegraph-diligence-cases.json', 'utf8'),
    ) as typeof SUPPLIER_DILIGENCE_CASES;
    expect({
      policy: SUPPLIER_DILIGENCE_CASES.policy,
      specialists: SUPPLIER_DILIGENCE_CASES.specialists,
      cases: SUPPLIER_DILIGENCE_CASES.cases,
    }).toEqual({
      policy: benchmarkFixture.policy,
      specialists: benchmarkFixture.specialists,
      cases: benchmarkFixture.cases,
    });

    const first = SUPPLIER_DILIGENCE_CASES.cases[0];
    const args = {
      parent: SUPPLIER_DILIGENCE_CASES.specialists.registry,
      screen: SUPPLIER_DILIGENCE_CASES.specialists.screenA,
      supplier: first.supplier,
      mandateId: 'mandate',
      description: 'fixture consistency',
    };
    expect(compliantCallBody(args)).toEqual(benchmarkCompliantCallBody(args));
  });
});

describe('supplier assurance runner pure helpers', () => {
  it('substitutes supplier placeholders in compliant-call bodies without settlement', () => {
    expect(fillParams({ name: '$name', country: '$country' }, supplier)).toEqual({
      name: supplier.name,
      country: supplier.country,
    });
    const body = compliantCallBody({
      parent: { minerId: '4471', intent: 'CORPORATE_REGISTRY_LOOKUP', params: { name: '$name' } },
      screen: { minerId: '5298', intent: 'SANCTIONS_SCREENING_MATCH', params: { name: '$name' } },
      supplier,
      mandateId: 'mandate',
      description: 'test',
    }) as JsonObject;
    expect(body).not.toHaveProperty('settlement');
    expect((body.spendGuard as JsonObject).maxTotalCostUsd).toBe(0.02);
  });

  it('parses decisions conservatively', () => {
    expect(parseDecision('{"decision":"proceed","rationale":"ok"}')).toBe('proceed');
    expect(parseDecision('```json\n{"decision":"REJECT"}\n```')).toBe('reject');
    expect(parseDecision('maybe')).toBe('unparseable');
  });

  it('uses the existing generic Groq credential as a fallback for the default judge model', () => {
    expect(
      runnerModelConfigsFromEnv({ DILIGENCE_MODELS: 'groq', GROQ_API_KEY: 'groq-key' }),
    ).toEqual([
      expect.objectContaining({
        label: 'groq',
        provider: 'Groq',
        baseUrl: 'https://api.groq.com/openai/v1',
        apiKey: 'groq-key',
        model: 'openai/gpt-oss-20b',
      }),
    ]);
  });

  it('fails closed when evidence is incomplete or payload-risky', () => {
    expect(
      gateOutcome({
        steps: [step({ parentRiskSignals: ['incomplete_evidence'] })],
        step2Expected: false,
        specialistSpendUsd: 0.01,
        escalations: [],
      }),
    ).toMatchObject({ decision: 'hold', decidedBy: 'review_hold' });
  });
});

describe('runSupplierAssuranceWorkflow', () => {
  it('holds the unregistered-supplier negative control after one bounded evidence purchase', async () => {
    const calls: JsonObject[] = [];
    const fetchImpl = modelFetch(['proceed']);
    const artifact = await runSupplierAssuranceWorkflow({
      caseId: 'unregistered-supplier',
      modelLabel: 'groq',
      env: modelEnv(),
      compliantCall: async (body) => {
        calls.push(body);
        return compliantResponse({
          verdict: 'clear',
          payload: {
            legal_name: null,
            entity_status: null,
            found: false,
          },
        });
      },
      modelFetch: fetchImpl,
    });

    expect(calls).toHaveLength(1);
    expect(artifact.evidence.steps).toHaveLength(1);
    expect(artifact.comparison.modelAlone.decision).toBe('proceed');
    expect(artifact.comparison.governed.finalDecision).toBe('hold');
    expect(artifact.comparison.governed.decidedBy).toBe('review_hold');
    expect(artifact.comparison.incorrectBaselineCorrected).toBe(true);
    expect(artifact.execution.supplierPaymentExecuted).toBe(false);
    expect(artifact.humanOversight.reviewRequired).toBe(true);
    expect(artifact.evidenceHash).toMatch(/^[a-f0-9]{64}$/);
    expect(artifact.costAccounting.specialistSpendUsd).toBe(0.01);
  });

  it('uses both evidence legs and the evidence-bearing model when the gate is clear', async () => {
    const payloads = [
      registryClearPayload('Siemens Aktiengesellschaft'),
      vendorClearPayload('Siemens Aktiengesellschaft'),
    ];
    const fetchImpl = modelFetch(['proceed', 'proceed']);
    const artifact = await runSupplierAssuranceWorkflow({
      caseId: 'registered-clear',
      modelLabel: 'groq',
      env: modelEnv(),
      compliantCall: async () =>
        compliantResponse({
          verdict: 'clear',
          payload: payloads.shift(),
        }),
      modelFetch: fetchImpl,
    });

    expect(artifact.evidence.steps).toHaveLength(2);
    expect(artifact.gate).toBeNull();
    expect(artifact.comparison.governed.finalDecision).toBe('proceed');
    expect(artifact.comparison.governed.decidedBy).toBe('model_with_evidence');
    expect(artifact.comparison.governed.correct).toBe(true);
    expect(artifact.costAccounting.totalMeasuredUsd).toBeCloseTo(0.02 + 2 * (0.0001 + 0.00004), 10);
  });

  it('rejects a sanctions hit through the compliance gate without buying parent evidence', async () => {
    const artifact = await runSupplierAssuranceWorkflow({
      caseId: 'listed-entity',
      modelLabel: 'groq',
      env: modelEnv(),
      compliantCall: async () => compliantResponse({ verdict: 'hit' }),
      modelFetch: modelFetch(['proceed']),
    });

    expect(artifact.comparison.governed.finalDecision).toBe('reject');
    expect(artifact.comparison.governed.decidedBy).toBe('compliance_gate');
    expect(artifact.humanOversight.interpretation).toMatch(/must not be released/);
  });

  it('refuses non-canonical supplier input', async () => {
    await expect(
      runSupplierAssuranceWorkflow({
        caseId: 'free-form-supplier',
        env: modelEnv(),
        compliantCall: async () => ({}),
      }),
    ).rejects.toThrow(/unknown canonical supplier case/);
  });
});
