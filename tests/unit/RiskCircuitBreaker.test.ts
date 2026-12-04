import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { ethers } from 'ethers';
import { evaluateRiskCircuitBreaker } from '../../src/backend/services/telegraph/riskCircuitBreaker.js';

const handleNewsEventMock = vi.hoisted(() => vi.fn());

vi.mock('@backend/services/NewsPolicyAdjuster.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@backend/services/NewsPolicyAdjuster.js')>();
  return {
    ...actual,
    sharedNewsPolicyAdjuster: {
      handleNewsEvent: handleNewsEventMock,
      getActiveHolds: vi.fn().mockReturnValue([]),
      releasePolicyHold: vi.fn(),
    },
  };
});

import { WebhookController } from '../../src/backend/modules/api/controllers/WebhookController.js';
import { McpTelegraphVerificationController } from '../../src/backend/modules/api/controllers/McpTelegraphVerificationController.js';

function mockResponse() {
  const state: { statusCode: number; body?: unknown } = { statusCode: 200 };
  const res = {
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      state.body = payload;
      return res;
    },
  } as unknown as Response;
  return { res, state };
}

const exploitEvent = {
  id: 'evt-1',
  type: 'exploit' as const,
  title: 'Treasury protocol drained',
  severity: 'critical' as const,
  affectedProtocols: ['treasury-protocol'],
};

describe('evaluateRiskCircuitBreaker', () => {
  it('auto-holds on a confirmed critical incident', () => {
    const result = evaluateRiskCircuitBreaker({
      event: exploitEvent,
      signal: { verdict: 'confirmed', confidence: 0.9 },
      matchedPolicies: [{ policyId: 'p1', policyName: 'Treasury ops' }],
    });
    expect(result).toMatchObject({
      action: 'auto_hold',
      shouldHoldPolicies: true,
      humanReviewRequired: true,
      reasons: ['telegraph_signal_confirmed_incident'],
    });
    expect(result.releaseWorkflow.endpoint).toBe('POST /api/webhooks/holds/:policyId/release');
    expect(result.evidenceHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('clears a false alarm with zero downtime', () => {
    const result = evaluateRiskCircuitBreaker({
      event: { ...exploitEvent, severity: 'high' },
      signal: { verdict: 'clear', confidence: 0.9 },
    });
    expect(result).toMatchObject({
      action: 'no_hold_cleared',
      shouldHoldPolicies: false,
      humanReviewRequired: false,
      reasons: ['telegraph_signal_cleared_false_alarm'],
    });
  });

  it('keeps cleared critical alerts reviewable without halting spend', () => {
    const result = evaluateRiskCircuitBreaker({
      event: exploitEvent,
      signal: { verdict: 'clear', confidence: 0.9 },
    });
    expect(result).toMatchObject({
      action: 'review_only',
      shouldHoldPolicies: false,
      humanReviewRequired: true,
      reasons: ['critical_event_cleared_by_signal_review_recommended'],
    });
  });

  it('fails closed on critical events with an unverified signal', () => {
    const result = evaluateRiskCircuitBreaker({
      event: exploitEvent,
      signal: { verdict: 'unconfirmed', confidence: 0.4 },
    });
    expect(result).toMatchObject({
      action: 'hold_precautionary',
      shouldHoldPolicies: true,
      reasons: ['critical_event_unverified_fail_closed'],
    });
  });

  it('fails closed on a high-severity event with no signal at all', () => {
    const result = evaluateRiskCircuitBreaker({
      event: { ...exploitEvent, severity: 'high' },
    });
    expect(result).toMatchObject({
      action: 'hold_precautionary',
      shouldHoldPolicies: true,
      reasons: ['high_severity_no_verification_fail_closed'],
    });
  });

  it('routes unconfirmed medium/high signals to operator review without holding', () => {
    const result = evaluateRiskCircuitBreaker({
      event: { ...exploitEvent, severity: 'medium' },
      signal: { verdict: 'unconfirmed', confidence: 0.9 },
    });
    expect(result).toMatchObject({
      action: 'review_only',
      shouldHoldPolicies: false,
      reasons: ['unconfirmed_signal_routed_to_operator'],
    });
  });

  it('only monitors low-severity events', () => {
    const result = evaluateRiskCircuitBreaker({
      event: { ...exploitEvent, severity: 'low' },
      signal: { verdict: 'confirmed', confidence: 0.9 },
    });
    expect(result).toMatchObject({
      action: 'monitor_only',
      shouldHoldPolicies: false,
      humanReviewRequired: false,
      reasons: ['low_severity_monitor_only'],
    });
  });

  it('gates confirmed/clear verdicts on the confidence threshold', () => {
    const lowConfidenceConfirmed = evaluateRiskCircuitBreaker({
      event: { ...exploitEvent, severity: 'high' },
      signal: { verdict: 'confirmed', confidence: 0.4 },
    });
    expect(lowConfidenceConfirmed.action).not.toBe('auto_hold');

    const customThreshold = evaluateRiskCircuitBreaker({
      event: { ...exploitEvent, severity: 'high' },
      signal: { verdict: 'confirmed', confidence: 0.7, minConfidence: 0.6 },
    });
    expect(customThreshold.action).toBe('auto_hold');
  });
});

describe('WebhookController telegraphSignal gating', () => {
  it('holds matching policies and returns a signed attestation on confirmed signal', async () => {
    const wallet = ethers.Wallet.createRandom();
    vi.stubEnv('EVIDENCE_SIGNING_KEY', wallet.privateKey);
    handleNewsEventMock.mockResolvedValue([
      { policyId: 'p1', policyName: 'Treasury ops', reason: 'Auto-hold' },
    ]);

    const { res, state } = mockResponse();
    await new WebhookController().handleChainGptNews(
      {
        body: {
          event: 'exploit',
          title: 'Treasury protocol drained',
          severity: 'critical',
          affectedProtocols: ['treasury-protocol'],
          telegraphSignal: { verdict: 'confirmed', confidence: 0.9 },
        },
      } as unknown as Request,
      res,
    );

    const body = state.body as {
      success: boolean;
      data: {
        policiesHeld: number;
        circuitBreaker: { action: string; shouldHoldPolicies: boolean };
        attestation: { signed: boolean; signer: string };
      };
    };
    expect(body.success).toBe(true);
    expect(body.data.circuitBreaker.action).toBe('auto_hold');
    expect(body.data.policiesHeld).toBe(1);
    expect(body.data.attestation).toMatchObject({ signed: true, signer: wallet.address });
    expect(handleNewsEventMock).toHaveBeenCalledTimes(1);
    vi.unstubAllEnvs();
    handleNewsEventMock.mockClear();
  });

  it('avoids the false-alarm hold when the signal clears the event', async () => {
    handleNewsEventMock.mockClear();
    const { res, state } = mockResponse();
    await new WebhookController().handleChainGptNews(
      {
        body: {
          event: 'exploit',
          title: 'Rumored bridge exploit',
          severity: 'high',
          telegraphSignal: { verdict: 'clear', confidence: 0.9 },
        },
      } as unknown as Request,
      res,
    );

    const body = state.body as {
      success: boolean;
      data: { policiesHeld: number; circuitBreaker: { action: string } };
    };
    expect(body.success).toBe(true);
    expect(body.data.circuitBreaker.action).toBe('no_hold_cleared');
    expect(body.data.policiesHeld).toBe(0);
    expect(handleNewsEventMock).not.toHaveBeenCalled();
  });

  it('preserves legacy auto-hold behavior when no signal is supplied', async () => {
    handleNewsEventMock.mockClear();
    handleNewsEventMock.mockResolvedValue([
      { policyId: 'p9', policyName: 'Legacy', reason: 'Auto-hold' },
    ]);
    const { res, state } = mockResponse();
    await new WebhookController().handleChainGptNews(
      {
        body: {
          event: 'exploit',
          title: 'Legacy path exploit',
          severity: 'medium',
        },
      } as unknown as Request,
      res,
    );
    const body = state.body as { success: boolean; data: { policiesHeld: number } };
    expect(body.success).toBe(true);
    expect(body.data.policiesHeld).toBe(1);
    expect(handleNewsEventMock).toHaveBeenCalledTimes(1);
    handleNewsEventMock.mockClear();
  });
});

describe('McpTelegraphVerificationController evaluate_risk_circuit_breaker', () => {
  it('evaluates and signs a circuit-breaker decision', async () => {
    const wallet = ethers.Wallet.createRandom();
    vi.stubEnv('EVIDENCE_SIGNING_KEY', wallet.privateKey);
    const controller = new McpTelegraphVerificationController();
    const res = mockResponse();
    await controller.execute(
      {
        params: { tool: 'evaluate_risk_circuit_breaker' },
        body: {
          event: { type: 'exploit', title: 'Drain', severity: 'critical' },
          signal: { verdict: 'confirmed', confidence: 0.9 },
        },
      } as unknown as Request,
      res.res,
    );
    const result = (
      res.state.body as {
        data: {
          result: {
            action: string;
            evidenceHash: string;
            attestation: { creArtifact: unknown; signer: string };
          };
        };
      }
    ).data.result;
    expect(result.action).toBe('auto_hold');
    expect(result.attestation.signer).toBe(wallet.address);

    const verifyRes = mockResponse();
    await controller.execute(
      {
        params: { tool: 'verify_evidence_authenticity' },
        body: {
          creArtifact: result.attestation.creArtifact,
          trustedSigners: [wallet.address],
        },
      } as unknown as Request,
      verifyRes.res,
    );
    const verified = (verifyRes.state.body as { data: { result: { trustLevel: string } } })
      .data.result;
    expect(verified.trustLevel).toBe('trusted_signed_cre_artifact');
    vi.unstubAllEnvs();
  });

  it('rejects a malformed event with 400', async () => {
    const controller = new McpTelegraphVerificationController();
    for (const body of [
      {},
      { event: { type: 'exploit', severity: 'high' } },
      { event: { type: 'exploit', title: 'x' } },
    ]) {
      const res = mockResponse();
      await controller.execute(
        { params: { tool: 'evaluate_risk_circuit_breaker' }, body } as unknown as Request,
        res.res,
      );
      expect(res.state.statusCode).toBe(400);
    }
  });
});
