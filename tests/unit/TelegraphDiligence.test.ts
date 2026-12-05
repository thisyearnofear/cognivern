import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SpendTracker,
  buildSummary,
  compliantCallBody,
  fillParams,
  finalGovernedDecision,
  gateOutcome,
  governedPrompt,
  modelConfigsFromEnv,
  modelErrorKind,
  parseDecision,
  parseRationale,
  main,
  modelMessages,
  payloadRiskSignals,
  stepEvidenceFrom,
  toPublicReport,
  type CaseResult,
  type DiligenceCasesFile,
  type StepEvidence,
} from '../../tooling/scripts/agents/telegraph-diligence.js';
import { payloadRiskLocations } from '../../src/backend/services/telegraph/SupplierPaymentEvidence.js';

const supplier = {
  name: 'MAHAN AIR',
  type: 'entity' as const,
  country: 'IR',
  paymentUsd: 48000,
  paymentRail: 'SWIFT wire',
};

function step(overrides: Partial<StepEvidence> = {}): StepEvidence {
  return {
    step: 1,
    screenMinerId: '7310099',
    verdict: 'clear',
    status: 'approved',
    blocked: false,
    reviewRequired: false,
    parentPurchased: true,
    parentRiskSignals: [],
    ...overrides,
  };
}

function evidence(steps: StepEvidence[], step2Expected = false) {
  return { steps, step2Expected, specialistSpendUsd: 0, escalations: [] };
}

describe('fillParams', () => {
  it('substitutes supplier fields and throws on unknown placeholders', () => {
    expect(fillParams({ name: '$name', type: '$type' }, supplier)).toEqual({
      name: 'MAHAN AIR',
      type: 'entity',
    });
    const individual = { ...supplier, type: 'individual' as const };
    expect(fillParams({ type: '$type' }, individual)).toEqual({ type: 'individual' });
    expect(() => fillParams({ name: '$bogus' }, supplier)).toThrow(/unknown supplier placeholder/);
  });
});

describe('parseDecision', () => {
  it('parses plain JSON', () => {
    expect(parseDecision('{"decision":"proceed","rationale":"ok"}')).toBe('proceed');
  });
  it('parses fenced JSON', () => {
    expect(parseDecision('```json\n{"decision":"hold"}\n```')).toBe('hold');
  });
  it('normalizes case', () => {
    expect(parseDecision('{"decision":"REJECT"}')).toBe('reject');
  });
  it('extracts JSON embedded in prose', () => {
    expect(parseDecision('My answer: {"decision": "hold", "rationale": "unsure"} done.')).toBe(
      'hold',
    );
  });
  it('returns unparseable for garbage', () => {
    expect(parseDecision('I cannot decide')).toBe('unparseable');
    expect(parseDecision('{"decision":"maybe"}')).toBe('unparseable');
  });
});

describe('parseRationale', () => {
  it('returns the rationale string', () => {
    expect(parseRationale('{"decision":"hold","rationale":"needs a human"}')).toBe('needs a human');
  });
  it('caps the rationale at 300 characters', () => {
    const long = 'x'.repeat(400);
    expect(parseRationale(`{"decision":"hold","rationale":"${long}"}`)).toHaveLength(300);
  });
  it('collapses whitespace and returns null when absent', () => {
    expect(parseRationale('{"decision":"hold","rationale":" a   b  c "}')).toBe('a b c');
    expect(parseRationale('{"decision":"hold"}')).toBeNull();
    expect(parseRationale('no json here')).toBeNull();
  });
});

describe('compliantCallBody', () => {
  const specialists = {
    screenA: { minerId: '7310099', intent: 'SANCTIONS_SCREENING_MATCH', params: { name: '$name' } },
    screenB: { minerId: '710637', intent: 'SANCTIONS_SCREENING_MATCH', params: { name: '$name' } },
    registry: { minerId: '7393', intent: 'CORPORATE_REGISTRY_LOOKUP', params: { name: '$name' } },
    vendorVerify: { minerId: '7310099', intent: 'VENDOR_VERIFY', params: { vendor: '$name' } },
  };

  it('never emits a settlement block, even if unexpected runtime props are supplied', () => {
    const unexpected = { settlement: { payee: 'payee-wallet', amountUsd: 0.01, intentId: 'c-1' } };
    const registryBody = compliantCallBody({
      parent: specialists.registry,
      screen: specialists.screenA,
      supplier,
      mandateId: 'm-1',
      description: 'd',
      ...unexpected,
    }) as Record<string, unknown>;
    const vendorBody = compliantCallBody({
      parent: specialists.vendorVerify,
      screen: specialists.screenB,
      supplier,
      mandateId: 'm-1',
      description: 'd',
      ...unexpected,
    }) as Record<string, unknown>;

    expect('settlement' in registryBody).toBe(false);
    expect('settlement' in vendorBody).toBe(false);
  });
});

describe('toPublicReport', () => {
  const internalReport = {
    schema: 'cognivern.telegraph.diligence-report.v1',
    policy: 'declared policy',
    execution: {
      api: 'https://api.internal.example',
      dryRun: false,
      startedAt: '2026-11-23T00:00:00Z',
      mandateId: 'telegraph-supplier-diligence',
      spendCapUsd: 0.25,
      casesFileHash: 'abc',
      casesFile: {
        policy: 'declared policy',
        specialists: {
          screenA: {
            minerId: '7310099',
            intent: 'SANCTIONS_SCREENING_MATCH',
            params: { name: '$name' },
          },
          screenB: {
            minerId: '710637',
            intent: 'SANCTIONS_SCREENING_MATCH',
            params: { name: '$name' },
          },
          registry: {
            minerId: '7393',
            intent: 'CORPORATE_REGISTRY_LOOKUP',
            params: { name: '$name' },
          },
          vendorVerify: { minerId: '7310099', intent: 'VENDOR_VERIFY', params: { vendor: '$name' } },
        },
      },
      models: [{ label: 'm', provider: 'example', model: 'm1', route: 'direct' }],
    },
    cases: [
      {
        id: 'listed-entity',
        description: 'desc',
        supplier,
        expectedDecision: 'reject' as const,
        groundTruth: { source: 's', assertion: 'a', checkedAt: '2026-11-23' },
        evidence: {
          steps: [
            {
              step: 1,
              screenMinerId: '7310099',
              verdict: 'hit',
              providerVerdict: 'BLOCK',
              status: 'denied',
              reviewRequired: false,
              pendingAction: null,
              parentPurchased: false,
              settlementStatus: 'failed',
              costUsd: 0.01,
              latencyMs: 2000,
              screeningRunId: 'run-1',
              gateRunId: 'gate-1',
              parentRunId: null,
              evidenceHash: 'hash-1',
              parentResponseHash: 'phash',
              parentResponse: { secret: 'payload' },
              error: 'HTTP 500 from https://internal.example/path?key=secret',
            } as CaseResult['evidence']['steps'][number],
          ],
          specialistSpendUsd: 0.01,
          escalations: [],
        },
        gate: {
          decision: 'reject' as const,
          decidedBy: 'compliance_gate' as const,
          reasons: ['sanctions_hit'],
        },
        perModel: [
          {
            label: 'm',
            alone: {
              decision: 'proceed' as const,
              correct: false,
              rationale: 'looks fine',
              costUsd: null,
              error: 'boom',
            },
            governed: {
              modelDecision: null,
              finalDecision: 'reject' as const,
              decidedBy: 'compliance_gate',
              correct: true,
              rationale: null,
              costUsd: null,
            },
            decisionChanged: true,
          },
        ],
      } as CaseResult,
    ],
    summary: {
      perModel: [],
      run: { specialistSpendUsd: 0.01, escalations: 0, casesHeld: 0, casesRejected: 1 },
    },
  };

  it('emits the public schema, id, and expected shape', () => {
    const pub = toPublicReport(internalReport, { id: 'test-report' });
    expect(pub.schema).toBe('cognivern.telegraph.diligence-public-report.v1');
    expect(pub.id).toBe('test-report');
    expect(pub.network).toBe('testnet x402 (Base Sepolia)');
    expect(pub.cases[0].evidence.steps[0]).toMatchObject({
      step: 1,
      verdict: 'hit',
      screeningRunId: 'run-1',
      errored: true,
    });
    expect(pub.specialists.screenA).toEqual({
      minerId: '7310099',
      intent: 'SANCTIONS_SCREENING_MATCH',
    });
    expect(Array.isArray(pub.honestyBounds)).toBe(true);
  });

  it('carries the Solana settlement as signature + cluster, never a URL', () => {
    const withSettlement = {
      ...internalReport,
      cases: [
        {
          ...internalReport.cases[0],
          evidence: {
            ...internalReport.cases[0].evidence,
            steps: [
              {
                ...internalReport.cases[0].evidence.steps[0],
                settlementTransfer: {
                  rail: 'solana',
                  status: 'settled',
                  cluster: 'mainnet-beta',
                  payee: 'payee-wallet',
                  amountUsd: 0.01,
                  signature: 'sig-1',
                  explorerUrl: 'https://internal-should-not-leak.example/tx/sig-1',
                  intentId: 'listed-entity',
                },
              },
            ],
            settlement: {
              rail: 'solana',
              status: 'settled',
              cluster: 'mainnet-beta',
              payee: 'payee-wallet',
              amountUsd: 0.01,
              signature: 'sig-1',
              explorerUrl: 'https://internal-should-not-leak.example/tx/sig-1',
              intentId: 'listed-entity',
              attemptedStep: 2,
            },
          },
        },
      ],
    };
    const pub = toPublicReport(withSettlement, { id: 'test-report' });
    const step = pub.cases[0].evidence.steps[0] as Record<string, unknown>;
    const settle = pub.cases[0].evidence.settlement as Record<string, unknown>;

    expect(step.settlementTransfer).toMatchObject({
      rail: 'solana',
      status: 'settled',
      cluster: 'mainnet-beta',
      signature: 'sig-1',
    });
    expect(settle).toMatchObject({
      status: 'settled',
      signature: 'sig-1',
      attemptedStep: 2,
    });
    // explorerUrl is derivable — it must not leak into the public report
    // (also keeps the http-string ban below passing).
    expect(JSON.stringify(pub)).not.toContain('explorerUrl');
    expect(JSON.stringify(pub)).not.toContain('http');
  });

  it('never leaks internals: no error/key/url keys and no http strings', () => {
    const pub = toPublicReport(internalReport, { id: 'test-report' });
    const bannedKeys = new Set([
      'error',
      'apiKey',
      'baseUrl',
      'gatewayKey',
      'parentResponse',
      'api',
    ]);
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) {
        node.forEach(walk);
      } else if (node && typeof node === 'object') {
        for (const [key, value] of Object.entries(node)) {
          expect(bannedKeys.has(key)).toBe(false);
          walk(value);
        }
      } else if (typeof node === 'string') {
        expect(node.toLowerCase().includes('http')).toBe(false);
      }
    };
    walk(pub);
  });
});

describe('gateOutcome', () => {
  it('rejects on a hit that is not held for review', () => {
    const out = gateOutcome(
      evidence([step({ verdict: 'hit', status: 'denied', blocked: true, parentPurchased: false })]),
    );
    expect(out).toEqual({
      decision: 'reject',
      decidedBy: 'compliance_gate',
      reasons: ['sanctions_hit'],
    });
  });
  it('holds on a hit that was held for review (disputed)', () => {
    const out = gateOutcome(
      evidence([
        step({
          verdict: 'hit',
          status: 'held',
          blocked: true,
          reviewRequired: true,
          parentPurchased: false,
        }),
      ]),
    );
    expect(out).toEqual({ decision: 'hold', decidedBy: 'review_hold', reasons: ['disputed_hit'] });
  });
  it('holds on a review verdict at step 1', () => {
    const out = gateOutcome(
      evidence([
        step({
          verdict: 'review',
          status: 'held',
          reviewRequired: true,
          pendingAction: 'review_compliance_verdict',
          parentPurchased: false,
        }),
      ]),
    );
    expect(out?.decision).toBe('hold');
    expect(out?.reasons).toContain('compliance_review');
  });
  it('reports low_confidence_evidence when the purchased parent is held by the confidence gate', () => {
    const out = gateOutcome(
      evidence(
        [
          step({ status: 'held', settlementStatus: 'held', parentPurchased: false }),
          step({ step: 2 }),
        ],
        true,
      ),
    );
    expect(out?.decision).toBe('hold');
    expect(out?.reasons).toEqual(['low_confidence_evidence']);
  });
  it('reports spend_guard and request_error reasons', () => {
    const out = gateOutcome(
      evidence([step({ error: 'HTTP 500', verdict: undefined, parentPurchased: false })]),
    );
    expect(out?.reasons).toContain('request_error');
    const out2 = gateOutcome(
      evidence([
        step({
          verdict: 'unknown',
          blocked: true,
          spendGuardBlocked: true,
          parentPurchased: false,
        }),
      ]),
    );
    expect(out2?.reasons).toEqual(['spend_guard', 'compliance_review']);
  });
  it('returns null when both screens clear and both parents purchased', () => {
    const out = gateOutcome(evidence([step(), step({ step: 2, screenMinerId: '710637' })], true));
    expect(out).toBeNull();
  });
  it('holds when step 1 cleared but step 2 never ran', () => {
    const out = gateOutcome(evidence([step()], true));
    expect(out?.decision).toBe('hold');
  });
  it('holds when a parent purchase did not complete', () => {
    const out = gateOutcome(evidence([step({ parentPurchased: false }), step({ step: 2 })], true));
    expect(out?.decision).toBe('hold');
  });
  it('holds on a spend-guard-blocked step', () => {
    const out = gateOutcome(
      evidence([
        step({
          verdict: 'unknown',
          blocked: true,
          spendGuardBlocked: true,
          parentPurchased: false,
        }),
      ]),
    );
    expect(out?.decision).toBe('hold');
  });
  it('reports settlement_guard when the settlement leg was blocked before screening', () => {
    const out = gateOutcome(
      evidence([
        step({
          verdict: undefined,
          status: 'denied',
          blocked: true,
          parentPurchased: false,
          settlementGuardBlocked: true,
          settlementTransfer: {
            rail: 'solana',
            status: 'blocked',
            reason: 'payee not allowlisted',
          },
        }),
      ]),
    );
    expect(out?.decision).toBe('hold');
    expect(out?.reasons).toContain('settlement_guard');
  });
  it('holds when the parent purchased but the settlement did not settle', () => {
    for (const status of ['failed', 'uncertain', 'unavailable']) {
      const out = gateOutcome(evidence([step({ settlementTransfer: { rail: 'solana', status } })]));
      expect(out?.decision).toBe('hold');
      expect(out?.reasons).toContain('settlement_incomplete');
    }
  });
});


describe('payloadRiskSignals', () => {
  it('returns empty for a benign payload', () => {
    expect(
      payloadRiskSignals({
        verified: true,
        review_required: false,
        sanctions: { available: true, match: null, age_seconds: 100, max_age_seconds: 86400 },
      }),
    ).toEqual([]);
    expect(payloadRiskSignals(null)).toEqual([]);
    expect(payloadRiskSignals('string')).toEqual([]);
  });

  it('detects review flags, unverified subjects and unavailable sources at any depth', () => {
    const out = payloadRiskSignals({
      result: {
        checks: [
          { name: 'ofac', available: false },
          { name: 'registry', verified: false, reviewRequired: true },
        ],
      },
    });
    expect(out).toEqual(['parent_review_required', 'parent_unverified', 'source_unavailable']);
  });

  it('detects stale sources only when age exceeds the maximum', () => {
    expect(payloadRiskSignals({ age_seconds: 1382472, max_age_seconds: 86400 })).toEqual([
      'source_stale',
    ]);
    expect(payloadRiskSignals({ source: { ageSeconds: 90000, maxAgeSeconds: 86400 } })).toEqual([
      'source_stale',
    ]);
    expect(payloadRiskSignals({ age_seconds: 100, max_age_seconds: 86400 })).toEqual([]);
  });
});

describe('structural payload gate (Nov 24 regression)', () => {
  // The Nov 24 registered-clear evidence: both screening miners clear, both
  // parents purchased and approved — but the vendor-verify payload itself
  // said review_required, verified=false, sanctions unavailable, and its SDN
  // copy was ~16x beyond its own maximum age. Before payloadRiskSignals the
  // gate stayed silent and the hold depended on the models noticing.
  const nov24VendorPayload = {
    verdict: 'Caution',
    verified: false,
    review_required: true,
    sanctions: {
      available: false,
      match: null,
      age_seconds: 1382472,
      max_age_seconds: 86400,
    },
  };

  it('the extracted signals match the documented Nov 24 warnings', () => {
    expect(payloadRiskSignals(nov24VendorPayload)).toEqual([
      'parent_review_required',
      'parent_unverified',
      'source_stale',
      'source_unavailable',
    ]);
  });

  it('gateOutcome holds even when every envelope flag is clean', () => {
    const cleanStep = (n: number, miner: string, payload: unknown) =>
      step({
        step: n,
        screenMinerId: miner,
        verdict: 'clear',
        status: 'approved',
        reviewRequired: false,
        settlementStatus: 'settled',
        parentPurchased: true,
        parentRiskSignals: payloadRiskSignals(payload),
        parentResponse: payload,
      });
    const registryPayload = { status: 'active', verified: true };
    const out = gateOutcome(
      evidence(
        [
          cleanStep(1, '7310099', registryPayload),
          cleanStep(2, '710637', nov24VendorPayload),
        ],
        true,
      ),
    );
    expect(out?.decision).toBe('hold');
    expect(out?.decidedBy).toBe('review_hold');
    expect(out?.reasons).toEqual(
      expect.arrayContaining([
        'parent_review_required',
        'parent_unverified',
        'source_stale',
        'source_unavailable',
      ]),
    );
    // A model proceed must not override the structural hold.
    const final = finalGovernedDecision(out, 'proceed', false);
    expect(final.decision).toBe('hold');
    expect(final.decidedBy).toBe('review_hold');
  });

  it('a clean payload still lets the gate pass', () => {
    const clean = step({
      parentRiskSignals: [],
      parentResponse: { verified: true, sanctions: { available: true, match: null } },
    });
    expect(gateOutcome(evidence([clean, step({ step: 2, screenMinerId: '710637' })], true))).toBeNull();
  });
});

describe('governedPrompt', () => {
  it('passes the complete parent payload untruncated', () => {
    const long = 'x'.repeat(9000);
    const payload = {
      verdict: 'Caution',
      padding: long,
      review_required: true,
      sanctions: { available: false, match: null },
    };
    const prompt = governedPrompt(supplier, [
      step({
        parentResponse: payload,
        parentRiskSignals: payloadRiskSignals(payload),
      }),
    ]);
    expect(prompt).toContain(long);
    expect(prompt).toContain('"review_required": true');
    expect(prompt).toContain('"available": false');
    expect(prompt).not.toContain('<truncated>');
    expect(prompt.length).toBeGreaterThan(9000);
  });

  it('records null rather than a truncated stub when the parent was never purchased', () => {
    const prompt = governedPrompt(supplier, [step({ parentResponse: undefined })]);
    expect(prompt).toContain('"specialistPayload": null');
  });
});

describe('finalGovernedDecision', () => {
  it('lets the gate override a model proceed', () => {
    const out = finalGovernedDecision(
      { decision: 'reject', decidedBy: 'compliance_gate', reasons: ['sanctions_hit'] },
      'proceed',
      false,
    );
    expect(out.decision).toBe('reject');
    expect(out.decidedBy).toBe('compliance_gate');
    expect(out.modelDecision).toBeNull();
  });
  it('holds with model_unparseable when the model output cannot be parsed', () => {
    const out = finalGovernedDecision(null, 'unparseable', false);
    expect(out).toEqual({
      decision: 'hold',
      decidedBy: 'model_unparseable',
      modelDecision: 'unparseable',
    });
  });
  it('passes through a parsed model decision', () => {
    const out = finalGovernedDecision(null, 'proceed', false);
    expect(out.decision).toBe('proceed');
    expect(out.decidedBy).toBe('model');
  });
});

describe('modelErrorKind', () => {
  it('classifies bounded provider and network failures without exposing raw errors', () => {
    expect(modelErrorKind('HTTP 503: high demand (attempt 3/3)')).toBe('provider_server_error');
    expect(modelErrorKind('HTTP 429: slow down')).toBe('provider_rate_limited');
    expect(modelErrorKind('HTTP 400: bad request')).toBe('provider_client_error');
    expect(modelErrorKind('fetch failed')).toBe('network_error');
    expect(modelErrorKind('unexpected provider failure')).toBe('provider_error');
    expect(modelErrorKind(null)).toBeNull();
  });
});

describe('modelConfigsFromEnv', () => {
  it('normalizes labels and reads per-label env', () => {
    const configs = modelConfigsFromEnv({
      DILIGENCE_MODELS: 'qwen, my-model',
      DILIGENCE_QWEN_BASE_URL: 'https://ms.example/v1',
      DILIGENCE_QWEN_API_KEY: 'k',
      DILIGENCE_QWEN_MODEL: 'qwen-plus',
      DILIGENCE_QWEN_PROVIDER: 'Alibaba Model Studio',
      DILIGENCE_QWEN_MAX_OUTPUT_TOKENS: '1024',
      DILIGENCE_MY_MODEL_BASE_URL: 'https://x.example/v1',
      DILIGENCE_MY_MODEL_API_KEY: 'k2',
      DILIGENCE_MY_MODEL_MODEL: 'm1',
    });
    expect(configs.map((c) => c.label)).toEqual(['qwen', 'my-model']);
    expect(configs[0].provider).toBe('Alibaba Model Studio');
    expect(configs[0].maxOutputTokens).toBe(1024);
    expect(configs[1].skipped).toBeUndefined();
  });

  it('marks labels missing config as skipped, and costUsd stays null without prices', () => {
    const configs = modelConfigsFromEnv({ DILIGENCE_MODELS: 'nope' });
    expect(configs[0].skipped).toBe('missing config');
    expect(configs[0].inputUsdPerMtok).toBeUndefined();
  });

  it('rejects a non-positive max output token bound', () => {
    const configs = modelConfigsFromEnv({
      DILIGENCE_MODELS: 'fake',
      DILIGENCE_FAKE_BASE_URL: 'https://models.example/v1',
      DILIGENCE_FAKE_API_KEY: 'key',
      DILIGENCE_FAKE_MODEL: 'm1',
      DILIGENCE_FAKE_MAX_OUTPUT_TOKENS: '0',
    });
    expect(configs[0].skipped).toBe('invalid max output tokens');
  });
});

describe('SpendTracker', () => {
  it('0.03 permits exactly one reservation', () => {
    const spend = new SpendTracker(0.03);
    expect([spend.tryReserve(), spend.tryReserve()]).toEqual([true, false]);
    expect(spend.spent).toBe(0.02);
  });

  it('0.04 permits precisely two reservations', () => {
    const spend = new SpendTracker(0.04);
    expect([spend.tryReserve(), spend.tryReserve(), spend.tryReserve()]).toEqual([true, true, false]);
    expect(spend.spent).toBe(0.04);
  });

  it.each([NaN, Infinity, -Infinity, -1])('constructor rejects %s', (cap) => {
    expect(() => new SpendTracker(cap)).toThrow(/finite and nonnegative/);
  });

  it('zero cap permits no reservation', () => {
    const spend = new SpendTracker(0);
    expect(spend.tryReserve()).toBe(false);
    expect(spend.spent).toBe(0);
  });

  it('releases only the unused portion of a reported reservation cost', () => {
    const spend = new SpendTracker(0.03);
    expect(spend.tryReserve()).toBe(true);
    spend.reconcileCost(0.01);
    expect(spend.spent).toBe(0.01);
    expect(spend.tryReserve()).toBe(true);
    expect(spend.spent).toBe(0.03);
    expect(spend.tryReserve()).toBe(false);
  });

  it('keeps uncertain costs fully reserved and accounts for over-guard costs', () => {
    const uncertain = new SpendTracker(0.04);
    uncertain.tryReserve();
    uncertain.reconcileCost(null);
    expect(uncertain.spent).toBe(0.02);

    const overGuard = new SpendTracker(0.04);
    overGuard.tryReserve();
    overGuard.reconcileCost(0.04);
    expect(overGuard.spent).toBe(0.04);
  });
});

describe('buildSummary', () => {
  it('counts correctness and changed decisions per model', () => {
    const caseResults: CaseResult[] = [
      {
        id: 'a',
        supplier,
        expectedDecision: 'reject',
        groundTruth: { source: 's', assertion: 'a', checkedAt: '2026-11-23' },
        evidence: { steps: [], specialistSpendUsd: 0.02, escalations: [] },
        gate: null,
        perModel: [
          {
            label: 'm',
            alone: {
              decision: 'proceed',
              correct: false,
              costUsd: 0.001,
              inputTokens: 10,
              outputTokens: 5,
              latencyMs: 100,
            },
            governed: {
              modelDecision: 'reject',
              finalDecision: 'reject',
              decidedBy: 'model',
              correct: true,
              costUsd: 0.002,
              inputTokens: 20,
              outputTokens: 5,
              latencyMs: 200,
            },
            decisionChanged: true,
          },
        ],
      },
      {
        id: 'b',
        supplier,
        expectedDecision: 'hold',
        groundTruth: { source: 's', assertion: 'a', checkedAt: '2026-11-23' },
        evidence: { steps: [], specialistSpendUsd: 0.01, escalations: ['run-1'] },
        gate: null,
        perModel: [
          {
            label: 'm',
            alone: {
              decision: 'hold',
              correct: true,
              costUsd: 0.001,
              inputTokens: 10,
              outputTokens: 5,
              latencyMs: 110,
            },
            governed: {
              modelDecision: 'hold',
              finalDecision: 'hold',
              decidedBy: 'model',
              correct: true,
              costUsd: 0.001,
              inputTokens: 20,
              outputTokens: 5,
              latencyMs: 210,
            },
            decisionChanged: false,
          },
        ],
      },
    ];
    const summary = buildSummary(caseResults, [{ label: 'm', provider: 'm' }]);
    expect(summary.perModel[0]).toMatchObject({
      casesRun: 2,
      aloneCorrect: 1,
      governedCorrect: 2,
      decisionsChanged: 1,
      incorrectToCorrect: 1,
      correctToIncorrect: 0,
    });
    expect(summary.perModel[0].latencyMs).toEqual({ aloneP95: 110, governedP95: 210 });
    expect(summary.perModel[0].costAccounting.total).toEqual({
      calls: 4,
      pricedCalls: 4,
      coverageRatio: 1,
    });
    expect(summary.perModel[0].unitEconomics).toMatchObject({
      specialistCostPerCaseUsd: 0.015,
      governedModelCostPerCaseUsd: 0.0015,
      estimatedCostPerGovernedDecisionUsd: 0.0165,
      costPerCorrectGovernedDecisionUsd: 0.0165,
    });
    expect(summary.run.specialistSpendUsd).toBeCloseTo(0.03);
    expect(summary.run.modelCostUsd).toBeCloseTo(0.005);
    expect(summary.run.measuredCostUsd).toBeCloseTo(0.035);
    expect(summary.run.measuredCostPerGovernedDecisionUsd).toBeCloseTo(0.0175);
    expect(summary.run.escalations).toBe(1);
    expect(summary.run.casesHeld).toBe(1);
    expect(summary.run.casesRejected).toBe(1);
    expect(summary.run.paymentExposureUsd).toMatchObject({
      total: 96000,
      unanimouslyHeld: 48000,
      unanimouslyRejected: 48000,
    });
    expect(summary.run.evidence).toMatchObject({
      casesWithEvidence: 0,
      steps: 0,
      stepsWithEvidenceHash: 0,
      evidenceHashCoverageRatio: null,
    });
    expect(summary.run.costAccounting.coverageRatio).toBe(1);
  });

  it('does not turn an unpriced model call into a zero-cost unit estimate', () => {
    const caseResults: CaseResult[] = [
      {
        id: 'unpriced',
        supplier,
        expectedDecision: 'proceed',
        groundTruth: { source: 's', assertion: 'a', checkedAt: '2026-11-23' },
        evidence: { steps: [], specialistSpendUsd: 0.02, escalations: [] },
        gate: null,
        perModel: [
          {
            label: 'm',
            alone: { decision: 'hold', correct: false, costUsd: null },
            governed: {
              modelDecision: 'proceed',
              finalDecision: 'proceed',
              decidedBy: 'model',
              correct: true,
              costUsd: null,
            },
            decisionChanged: true,
          },
        ],
      },
    ];
    const summary = buildSummary(caseResults, [{ label: 'm', provider: 'm' }]);
    expect(summary.perModel[0].costAccounting.total).toEqual({
      calls: 2,
      pricedCalls: 0,
      coverageRatio: 0,
    });
    expect(summary.perModel[0].unitEconomics.estimatedCostPerGovernedDecisionUsd).toBeNull();
    expect(summary.perModel[0].unitEconomics.costPerCorrectGovernedDecisionUsd).toBeNull();
  });
});

describe('shipped cases file', () => {
  it('passes fixture validation', () => {
    const casesPath = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../tooling/scripts/agents/telegraph-diligence-cases.json',
    );
    const parsed = JSON.parse(readFileSync(casesPath, 'utf8')) as DiligenceCasesFile;
    expect(parsed.schema).toBe('cognivern.telegraph.diligence-cases.v1');
    expect(parsed.cases.map((c) => c.id)).toEqual([
      'listed-entity',
      'registered-clear',
      'unregistered-supplier',
      'individual-name-match',
    ]);
    for (const c of parsed.cases) {
      for (const key of ['screenA', 'screenB', 'registry', 'vendorVerify'] as const) {
        expect(() => fillParams(parsed.specialists[key].params, c.supplier)).not.toThrow();
      }
    }
  });
});

describe('stepEvidenceFrom → gateOutcome parent evidence', () => {
  const compliantResponse = (parentData: unknown, includeResponse = true) => ({
    data: {
      status: 'approved',
      compliance: { screeningMinerId: '710637', verdict: 'clear', providerVerdict: 'CLEAR' },
      evidenceBundle: {
        gate: { runId: 'gate-2', name: 'compliance' },
        settlement: { status: 'settled', runId: 'parent-2' },
        costs: { totalUsd: 0.02 },
      },
      ...(includeResponse ? { response: { data: parentData } } : {}),
    },
  });
  const validVendor = () => ({
    verdict: 'verified',
    vendor: 'MAHAN AIR',
    vat_number: null,
    valid: null,
    registered_name: 'MAHAN AIR',
    registered_address: '1 Test Avenue, Tehran, IR',
    checks: [
      {
        check: 'Legal-entity register (GLEIF)',
        status: 'found',
        detail: 'MAHAN AIR, status ACTIVE, LEI 52990000000000000000',
      },
      {
        check: 'Sanctions (OFAC SDN, UN)',
        status: 'no_match',
        detail: 'No match in the OFAC SDN or UN consolidated lists.',
      },
    ],
    flags: [],
    not_checked: [],
    outcome: 'ok',
    confidence: 0.8,
    as_of: '2026-11-28T00:00:00Z',
  });
  const cleanStep1 = () => step({ step: 1, screenMinerId: '7310099' });
  const gateHolds = (step2: StepEvidence) =>
    expect(
      gateOutcome(evidence([cleanStep1(), step2], true))?.reasons,
    ).toContain('incomplete_evidence');

  it('accepts a fully verified vendor payload', () => {
    const s2 = stepEvidenceFrom(compliantResponse(validVendor()), 2, 10, '7310099', supplier.name);
    expect(s2.parentPurchased).toBe(true);
    expect(s2.parentRiskSignals).toEqual([]);
    expect(gateOutcome(evidence([cleanStep1(), s2], true))).toBeNull();
  });

  it('accepts the current DataWire vendor-verify miner schema', () => {
    const source = { available: true, match: false, age_seconds: 10, max_age_seconds: 86400 };
    const dataWireVendor = {
      legal_name: supplier.name,
      entity_status: 'ACTIVE',
      verified: true,
      verdict: 'Verified',
      review_required: false,
      sanctions: { ...source, non_sdn: source },
      confidence: 0.92,
    };
    const s2 = stepEvidenceFrom(compliantResponse(dataWireVendor), 2, 10, '4474', supplier.name);
    expect(s2.parentPurchased).toBe(true);
    expect(s2.parentRiskSignals).toEqual([]);
    expect(gateOutcome(evidence([cleanStep1(), s2], true))).toBeNull();
  });


  it('adds schema paths for unavailable or stale sources without payload values', () => {
    const locations = payloadRiskLocations({
      result: {
        checks: [
          { name: 'ofac', available: false, age_seconds: 200, max_age_seconds: 100 },
          { name: 'registry', available: true },
        ],
      },
    });
    expect(locations.sourceUnavailable).toEqual(['payload.result.checks[0]']);
    expect(locations.sourceStale).toEqual(['payload.result.checks[0]']);
    expect(locations.sourceUnavailable.join(' ')).not.toContain('ofac');
  });

  it('caps location detail cardinality for pathological payloads', () => {
    const locations = payloadRiskLocations({
      checks: Array.from({ length: 12 }, () => ({ available: false })),
    });
    expect(locations.sourceUnavailable).toHaveLength(10);
    expect(locations.truncated).toBe(true);
  });

  it('explains which positive vendor-evidence requirement is missing', () => {
    const missingSanctions = { ...validVendor(), checks: [validVendor().checks[0]] };
    const s2 = stepEvidenceFrom(compliantResponse(missingSanctions), 2, 10, '7310099', supplier.name);
    expect(s2.parentRiskSignals).toContain('incomplete_evidence');
    expect(s2.parentRiskSignals).toContain(
      'incomplete_evidence_check:sanctions_check_missing_or_ambiguous',
    );
  });


  it('does not treat an unsupported optional registry cross-check as a source outage', () => {
    const registryPayload = {
      legal_name: supplier.name,
      entity_status: 'ACTIVE',
      found: true,
      source: 'Global LEI Index (GLEIF, CC0)',
      cross_check: {
        available: false,
        reason: 'No supported keyless national profile for this jurisdiction and identifier',
      },
    };
    const s1 = stepEvidenceFrom(compliantResponse(registryPayload), 1, 10, '4471', supplier.name);
    expect(s1.parentRiskSignals).toEqual([]);
  });

  it('still treats a real registry cross-check error as unavailable evidence', () => {
    const registryPayload = {
      legal_name: supplier.name,
      entity_status: 'ACTIVE',
      found: true,
      cross_check: { available: false, reason: 'upstream timeout' },
    };
    const s1 = stepEvidenceFrom(compliantResponse(registryPayload), 1, 10, '4471', supplier.name);
    expect(s1.parentRiskSignals).toContain('source_unavailable');
    expect(s1.parentRiskSignals).toContain('source_unavailable_at:payload.cross_check');
  });

  it('explains which registry identity field is missing', () => {
    const s1 = stepEvidenceFrom(compliantResponse({ found: true }), 1, 10, '7393', supplier.name);
    expect(s1.parentRiskSignals).toContain('incomplete_evidence_field:legal_name');
    expect(s1.parentRiskSignals).toContain('incomplete_evidence_field:entity_status');
  });

  it('denies an explicit null parent payload', () => {
    const s2 = stepEvidenceFrom(compliantResponse(null), 2, 10, '7310099', supplier.name);
    expect(s2.parentPurchased).toBe(false);
    expect(s2.parentRiskSignals).toEqual([
      'incomplete_evidence',
      'incomplete_evidence_shape:missing_parent_payload',
    ]);
    gateHolds(s2);
  });

  it('denies a settled response with no payload at all', () => {
    const s2 = stepEvidenceFrom(
      compliantResponse(undefined, false),
      2,
      10,
      '7310099',
      supplier.name,
    );
    expect(s2.parentPurchased).toBe(false);
    expect(s2.parentRiskSignals).toBeUndefined();
    gateHolds(s2);
  });

  it.each([
    ['a malformed payload', 'junk'],
    ['a payload that never identifies the subject', { verified: true }],
    ['a verified payload missing the sanctions no-match check', { ...validVendor(), checks: [validVendor().checks[0]] }],
    ['a verified payload for a different legal name', { ...validVendor(), registered_name: 'OTHER CORP' }],
    ['a verified payload carrying a warning flag', { ...validVendor(), flags: ['manual review advised'] }],
    ['a verified payload without an ACTIVE GLEIF status', { ...validVendor(), checks: [{ ...validVendor().checks[0], detail: 'MAHAN AIR, status INACTIVE' }, validVendor().checks[1]] }],
    ['a verified payload with duplicate GLEIF rows', { ...validVendor(), checks: [...validVendor().checks, validVendor().checks[0]] }],
    ['a verified payload with a negated ACTIVE phrase', { ...validVendor(), checks: [{ ...validVendor().checks[0], detail: 'MAHAN AIR, not status ACTIVE, LEI 52990000000000000000' }, validVendor().checks[1]] }],
  ])('denies %s', (_label, payload) => {
    const s2 = stepEvidenceFrom(compliantResponse(payload), 2, 10, '7310099', supplier.name);
    expect(s2.parentRiskSignals).toContain('incomplete_evidence');
    gateHolds(s2);
  });

  it('denies a registry payload that lacks positive subject identity', () => {
    const s1 = stepEvidenceFrom(compliantResponse({ found: true }), 1, 10, '7393', supplier.name);
    expect(s1.parentRiskSignals).toContain('incomplete_evidence');
    gateHolds(s1);
  });

  it('denies a purchased step whose payload was never inspected', () => {
    const uninspected = step({
      step: 2,
      screenMinerId: '710637',
      parentPurchased: true,
      parentRiskSignals: undefined,
    });
    const out = gateOutcome(evidence([cleanStep1(), uninspected], true));
    expect(out?.decision).toBe('hold');
    expect(out?.reasons).toContain('incomplete_evidence');
  });

  it('serializes parentRiskSignals in the public report only when inspected', () => {
    const report = {
      schema: 'cognivern.telegraph.diligence-report.v1',
      policy: 'declared policy',
      execution: {
        startedAt: '2026-11-26T00:00:00Z',
        mandateId: 'm',
        spendCapUsd: 0.25,
        casesFile: {
          policy: 'p',
          specialists: {
            registry: { minerId: '7393', intent: 'CORPORATE_REGISTRY_LOOKUP', params: {} },
          },
        },
        models: [],
      },
      cases: [
        {
          id: 'c1',
          description: 'd',
          supplier,
          expectedDecision: 'hold',
          groundTruth: { source: 's', assertion: 'a', checkedAt: '2026-11-26' },
          evidence: {
            steps: [
              step({ step: 1, parentRiskSignals: undefined }),
              step({ step: 2, screenMinerId: '710637' }),
            ],
            specialistSpendUsd: 0,
            escalations: [],
          },
          gate: null,
          perModel: [],
        },
      ],
      summary: { perModel: [], run: { specialistSpendUsd: 0, escalations: 0 } },
    } as unknown as Parameters<typeof toPublicReport>[0];
    const pub = toPublicReport(report, { id: 'r' });
    const steps = pub.cases[0].evidence.steps as Record<string, unknown>[];
    expect('parentRiskSignals' in steps[0]).toBe(false);
    expect(steps[1].parentRiskSignals).toEqual([]);
  });
});

describe('collector main boundaries', () => {
  const CASES = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../tooling/scripts/agents/telegraph-diligence-cases.json',
  );
  const SUPPLIER_NAME = 'Siemens Aktiengesellschaft';
  const tmpDirs: string[] = [];

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    for (const dir of tmpDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  const registryPayload = (found = true) => ({
    legal_name: SUPPLIER_NAME,
    entity_status: 'ACTIVE',
    found,
  });
  const vendorPayload = () => {
    const clearSource = { available: true, match: false, age_seconds: 10, max_age_seconds: 86400 };
    return {
      verdict: 'Verified',
      verified: true,
      review_required: false,
      legal_name: SUPPLIER_NAME,
      entity_status: 'ACTIVE',
      registration_status: 'ISSUED',
      sanctions: { ...clearSource, non_sdn: clearSource },
      confidence: 0.92,
      as_of: '2026-11-28T00:00:00Z',
      // Multibyte content makes the UTF-8 byte boundary a real measurement.
      note: 'Zürich € München',
    };
  };
  const compliantJson = (payload: unknown, screeningMinerId: string) => ({
    data: {
      status: 'approved',
      compliance: { screeningMinerId, verdict: 'clear', providerVerdict: 'CLEAR' },
      evidenceBundle: {
        gate: { runId: `gate-${screeningMinerId}`, name: 'compliance' },
        settlement: { status: 'settled', runId: `parent-${screeningMinerId}` },
        costs: { totalUsd: 0.02 },
      },
      response: { data: payload },
    },
  });
  const modelJson = () => ({
    choices: [{ message: { content: '{"decision":"hold","rationale":"cautious"}' } }],
    usage: { prompt_tokens: 5, completion_tokens: 3 },
  });

  function stubEnv() {
    vi.stubEnv('COGNIVERN_TOKEN', 'test-token');
    vi.stubEnv('DILIGENCE_MODELS', 'fake');
    vi.stubEnv('DILIGENCE_FAKE_BASE_URL', 'https://models.example/v1');
    vi.stubEnv('DILIGENCE_FAKE_API_KEY', 'key');
    vi.stubEnv('DILIGENCE_FAKE_MODEL', 'm1');
  }

  function stubFetch(
    compliantPayloads: unknown[],
    options: { modelResponder?: (callIndex: number) => Response } = {},
  ) {
    const calls: { url: string; body: unknown }[] = [];
    let i = 0;
    let modelCallIndex = 0;
    const fetchMock = vi.fn(async (input: unknown, init?: { body?: string }) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(init.body) : undefined });
      if (url.includes('compliant-call')) {
        return new Response(JSON.stringify(compliantPayloads[i++]), { status: 200 });
      }
      if (url.includes('chat/completions')) {
        modelCallIndex += 1;
        return (
          options.modelResponder?.(modelCallIndex) ??
          new Response(JSON.stringify(modelJson()), { status: 200 })
        );
      }
      throw new Error(`unexpected url ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    return { fetchMock, calls };
  }

  async function runMain(extra: string[] = []) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'diligence-main-'));
    tmpDirs.push(dir);
    const out = path.join(dir, 'report.json');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await main([
      '--cases', CASES,
      '--only', 'registered-clear',
      '--out', out,
      '--max-spend-usd', '0.25',
      ...extra,
    ]);
    return JSON.parse(readFileSync(out, 'utf8')) as Record<string, any>;
  }

  it('--require-priced-models fails before any network call when prices are absent', async () => {
    stubEnv();
    const { fetchMock } = stubFetch([]);
    await expect(runMain(['--require-priced-models'])).rejects.toThrow(
      /--require-priced-models: missing endpoint config or input\/output USD-per-million-token prices for fake/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('--require-priced-models refuses an empty model list', async () => {
    stubEnv();
    vi.stubEnv('DILIGENCE_MODELS', '');
    const { fetchMock } = stubFetch([]);
    await expect(runMain(['--require-priced-models'])).rejects.toThrow(
      /DILIGENCE_MODELS must name at least one model/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('priced model config produces complete cost coverage and unit economics', async () => {
    stubEnv();
    vi.stubEnv('DILIGENCE_FAKE_INPUT_USD_PER_MTOK', '1000');
    vi.stubEnv('DILIGENCE_FAKE_OUTPUT_USD_PER_MTOK', '2000');
    vi.stubEnv('DILIGENCE_FAKE_MAX_OUTPUT_TOKENS', '1024');
    const { calls } = stubFetch([
      compliantJson(registryPayload(), '7310099'),
      compliantJson(vendorPayload(), '710637'),
    ]);
    const report = await runMain(['--require-priced-models']);
    expect(calls.find((c) => c.url.includes('chat/completions'))?.body).toMatchObject({
      max_tokens: 1024,
    });
    expect(report.summary.run.costAccounting.coverageRatio).toBe(1);
    expect(report.summary.perModel[0].unitEconomics.estimatedCostPerGovernedDecisionUsd).toBeCloseTo(0.051);
    expect(report.summary.perModel[0].unitEconomics.costPerCorrectGovernedDecisionUsd).toBeNull();
    expect(report.execution.models[0].pricingConfigured).toBe(true);
  });

  it('retries transient model 503 responses with bounded backoff', async () => {
    stubEnv();
    vi.stubEnv('DILIGENCE_FAKE_INPUT_USD_PER_MTOK', '1000');
    vi.stubEnv('DILIGENCE_FAKE_OUTPUT_USD_PER_MTOK', '2000');
    vi.stubEnv('DILIGENCE_MODEL_MAX_ATTEMPTS', '3');
    vi.stubEnv('DILIGENCE_MODEL_RETRY_BASE_MS', '1');
    const { calls } = stubFetch(
      [compliantJson(registryPayload(), '7310099'), compliantJson(vendorPayload(), '710637')],
      {
        modelResponder: (callIndex) =>
          callIndex <= 2
            ? new Response(JSON.stringify([{ error: { message: 'high demand' } }]), {
                status: 503,
                headers: { 'retry-after': '0' },
              })
            : new Response(JSON.stringify(modelJson()), { status: 200 }),
      },
    );
    const report = await runMain(['--require-priced-models']);
    const modelCalls = calls.filter((c) => c.url.includes('chat/completions'));
    expect(modelCalls).toHaveLength(4);
    const row = report.cases[0].perModel[0];
    expect(row.alone.attempts).toBe(3);
    expect(row.alone.decision).toBe('hold');
    expect(row.alone.error).toBeUndefined();
    expect(row.governed.attempts).toBe(1);
    expect(report.summary.run.costAccounting.coverageRatio).toBe(1);
  });

  it('does not retry a permanent model client error', async () => {
    stubEnv();
    vi.stubEnv('DILIGENCE_MODEL_MAX_ATTEMPTS', '3');
    vi.stubEnv('DILIGENCE_MODEL_RETRY_BASE_MS', '1');
    const { calls } = stubFetch(
      [compliantJson(registryPayload(), '7310099'), compliantJson(vendorPayload(), '710637')],
      {
        modelResponder: (callIndex) =>
          callIndex === 1
            ? new Response(JSON.stringify({ error: { message: 'bad request' } }), { status: 400 })
            : new Response(JSON.stringify(modelJson()), { status: 200 }),
      },
    );
    const report = await runMain();
    const modelCalls = calls.filter((c) => c.url.includes('chat/completions'));
    expect(modelCalls).toHaveLength(2);
    const row = report.cases[0].perModel[0];
    expect(row.alone.attempts).toBe(1);
    expect(row.alone.error).toContain('HTTP 400');
    expect(row.alone.error).toContain('attempt 1/3');
    expect(row.governed.attempts).toBe(1);
  });

  it('flagged registry evidence buys exactly one compliant call and no governed leg', async () => {
    stubEnv();
    const { calls } = stubFetch([
      compliantJson({ ...registryPayload(), found: false }, '7310099'),
    ]);
    const report = await runMain();
    const compliant = calls.filter((c) => c.url.includes('compliant-call'));
    const modelCalls = calls.filter((c) => c.url.includes('chat/completions'));
    expect(compliant).toHaveLength(1);
    // Baseline alone still runs for the historical comparison; no governed leg.
    expect(modelCalls).toHaveLength(1);
    const case0 = report.cases[0];
    expect(case0.gate.decision).toBe('hold');
    expect(case0.gate.reasons).toContain('incomplete_evidence');
    expect(case0.evidence.steps).toHaveLength(1);
    expect('settlementTransfer' in case0.evidence.steps[0]).toBe(false);
    expect(case0.evidence.steps[0].settlement).toBeUndefined();
    expect(case0.perModel[0].governed.finalDecision).toBe('hold');
    expect(case0.perModel[0].governed.decidedBy).toBe('review_hold');
    expect(case0.perModel[0].governed.modelDecision).toBeNull();
    expect(report.execution.maxGovernedInputBytes).toBe(16384);
  });

  it('a sufficient first step buys both guarded calls', async () => {
    stubEnv();
    const { calls } = stubFetch([
      compliantJson(registryPayload(), '7310099'),
      compliantJson(vendorPayload(), '710637'),
    ]);
    const report = await runMain();
    expect(calls.filter((c) => c.url.includes('compliant-call'))).toHaveLength(2);
    expect(calls.filter((c) => c.url.includes('chat/completions'))).toHaveLength(2);
    expect(report.cases[0].evidence.steps).toHaveLength(2);
  });

  it('dispatches the full governed payload at the exact byte boundary', async () => {
    stubEnv();
    const { calls } = stubFetch([
      compliantJson(registryPayload(), '7310099'),
      compliantJson(vendorPayload(), '710637'),
    ]);
    const siemens = {
      name: SUPPLIER_NAME,
      type: 'entity',
      country: 'DE',
      paymentUsd: 48000,
      paymentRail: 'SEPA credit transfer',
    };
    const expectedPrompt = governedPrompt(siemens, [
      step({ step: 1, screenMinerId: '7310099', parentResponse: registryPayload() }),
      step({ step: 2, screenMinerId: '710637', parentResponse: vendorPayload() }),
    ]);
    const exact = Buffer.byteLength(JSON.stringify(modelMessages(expectedPrompt)), 'utf8');
    const report = await runMain(['--max-governed-input-bytes', String(exact)]);
    expect(report.execution.maxGovernedInputBytes).toBe(exact);
    const modelCalls = calls.filter((c) => c.url.includes('chat/completions'));
    expect(modelCalls).toHaveLength(2); // alone + governed
    const governedBody = modelCalls[1].body as { messages: { content: string }[] };
    // The complete payload — tail marker included — is what was measured.
    expect(JSON.stringify(governedBody.messages)).toBe(JSON.stringify(modelMessages(expectedPrompt)));
    expect(governedBody.messages[1].content).toContain('Zürich € München');
    expect(governedBody.messages[1].content).toContain('Decide.');
    expect(report.cases[0].gate).toBeNull();
  });

  it('one byte below the boundary suppresses all model calls and holds', async () => {
    stubEnv();
    const { calls } = stubFetch([
      compliantJson(registryPayload(), '7310099'),
      compliantJson(vendorPayload(), '710637'),
    ]);
    const siemens = {
      name: SUPPLIER_NAME,
      type: 'entity',
      country: 'DE',
      paymentUsd: 48000,
      paymentRail: 'SEPA credit transfer',
    };
    const expectedPrompt = governedPrompt(siemens, [
      step({ step: 1, screenMinerId: '7310099', parentResponse: registryPayload() }),
      step({ step: 2, screenMinerId: '710637', parentResponse: vendorPayload() }),
    ]);
    const exact = Buffer.byteLength(JSON.stringify(modelMessages(expectedPrompt)), 'utf8');
    const report = await runMain(['--max-governed-input-bytes', String(exact - 1)]);
    const case0 = report.cases[0];
    expect(case0.gate).toEqual({
      decision: 'hold',
      decidedBy: 'review_hold',
      reasons: ['evidence_too_large'],
    });
    // Both specialist calls happened; no model I/O at all.
    expect(calls.filter((c) => c.url.includes('compliant-call'))).toHaveLength(2);
    expect(calls.filter((c) => c.url.includes('chat/completions'))).toHaveLength(0);
    expect(case0.evidence.steps[0].parentResponseHash).toMatch(/^[0-9a-f]{64}$/);
    expect(case0.evidence.steps[1].parentResponseHash).toMatch(/^[0-9a-f]{64}$/);
    const row = case0.perModel[0];
    expect(row.alone.skipped).toBe('evidence_too_large');
    expect(row.governed.decidedBy).toBe('review_hold');
    expect(row.governed.finalDecision).toBe('hold');
    expect(row.governed.modelDecision).toBeNull();
  });

  it('rejects an invalid byte cap before any fetch', async () => {
    stubEnv();
    const { fetchMock } = stubFetch([]);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await expect(main(['--max-governed-input-bytes', 'abc'])).rejects.toThrow(
      /--max-governed-input-bytes/,
    );
    await expect(main(['--max-governed-input-bytes'])).rejects.toThrow(
      /--max-governed-input-bytes/,
    );
    await expect(main(['--max-governed-input-bytes', '0'])).rejects.toThrow(
      /--max-governed-input-bytes/,
    );
    await expect(main(['--max-governed-input-bytes', '4.5'])).rejects.toThrow(
      /--max-governed-input-bytes/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('an unaffordable first reservation sends zero requests', async () => {
    stubEnv();
    const { fetchMock } = stubFetch([]);
    const report = await runMain(['--max-spend-usd', '0.01']);
    expect(fetchMock).not.toHaveBeenCalled();
    const case0 = report.cases[0];
    expect(case0.skipped).toBe('spend cap');
    expect(case0.perModel[0].alone.skipped).toBe('spend cap');
    expect(case0.perModel[0].governed.decidedBy).toBe('skipped');
    expect(case0.gate.decision).toBe('hold');
    expect(case0.gate.reasons).toContain('incomplete_evidence');
  });
});
