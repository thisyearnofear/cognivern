import { describe, expect, it, vi } from 'vitest';
import { ethers } from 'ethers';
import type { Request, Response } from 'express';
import {
  McpTelegraphVerificationController,
  compareModelOutcomes,
  costPerVerifiedAnswer,
  paymentScreeningPlan,
} from '../../src/backend/modules/api/controllers/McpTelegraphVerificationController.js';
import { sha256CanonicalJson } from '../../src/backend/services/telegraph/stableJson.js';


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

function sealedBundle() {
  const core = {
    schema: 'cognivern.telegraph.compliant-call-evidence.v1',
    generatedAt: '2026-12-03T00:00:00.000Z',
    attemptId: 'mcp-test',
    workspaceId: 'ws',
    agentId: 'agent',
    request: { bodyHash: 'a'.repeat(64) },
  };
  return { ...core, evidenceHash: sha256CanonicalJson(core) };
}

describe('compareModelOutcomes', () => {
  it('aggregates verdicts, excludes unknowns from accuracy, and tracks baseline transitions', () => {
    const result = compareModelOutcomes({
      baselineModel: 'baseline',
      cases: [
        {
          caseId: 'case-1',
          outcomes: { baseline: 'incorrect', governed: 'correct' },
        },
        {
          caseId: 'case-2',
          outcomes: { baseline: 'correct', governed: 'correct' },
        },
        {
          caseId: 'case-3',
          outcomes: { baseline: 'correct', governed: 'unknown' },
        },
        {
          caseId: 'case-4',
          outcomes: { baseline: 'partial', governed: 'incorrect' },
        },
      ],
    });

    expect(result.caseCount).toBe(4);
    expect(result.models.governed).toMatchObject({
      total: 4,
      correct: 2,
      incorrect: 1,
      unknown: 1,
    });
    expect(result.models.governed.verifiedAccuracy).toBeCloseTo(2 / 3);
    expect(result.models.governed.unknownRate).toBe(0.25);
    expect(result.directionalTransitionsVsBaseline.governed).toEqual({
      incorrectToCorrect: 1,
      correctToIncorrect: 0,
      correctToUnknown: 1,
    });
  });

  it('normalizes unrecognized verdicts to unknown', () => {
    const result = compareModelOutcomes({
      cases: [{ caseId: 'case-1', outcomes: { model: 'not-a-verdict' } }],
    });
    expect(result.models.model.unknown).toBe(1);
    expect(result.models.model.verifiedAccuracy).toBeNull();
  });
});

describe('costPerVerifiedAnswer', () => {
  it('computes cost and accuracy without treating unknowns as correct', () => {
    const result = costPerVerifiedAnswer({
      totalCostUsd: 0.3,
      correct: 2,
      incorrect: 1,
      partial: 1,
      unknown: 2,
    });

    expect(result.total).toBe(6);
    expect(result.verifiedAccuracy).toBe(0.5);
    expect(result.unknownRate).toBeCloseTo(1 / 3);
    expect(result.costPerVerifiedCorrectUsd).toBeCloseTo(0.15);
    expect(result.costPerEvaluatedAnswerUsd).toBeCloseTo(0.075);
  });

  it('returns null rates when no evaluated or correct answers exist', () => {
    const result = costPerVerifiedAnswer({ totalCostUsd: 1, unknown: 3 });
    expect(result.verifiedAccuracy).toBeNull();
    expect(result.costPerVerifiedCorrectUsd).toBeNull();
    expect(result.costPerEvaluatedAnswerUsd).toBeNull();
  });
});

describe('paymentScreeningPlan', () => {
  it('is explicitly non-executing and fails unknown cases toward human review', () => {
    const result = paymentScreeningPlan({
      supplier: { name: 'Example Supplier', type: 'entity', country: 'GB' },
      payment: { amountUsd: 48000, rail: 'SWIFT wire', payee: 'supplier-wallet' },
    });

    expect(result.execution).toBe('plan_only');
    expect(result.paymentExecuted).toBe(false);
    expect(result.x402SpendUsd).toBe(0);
    expect(result.amountTier).toBe('high');
    expect(result.humanReviewRequired).toBe(true);
    expect(result.decisionPolicy.hit).toMatch(/fail_closed/);
    expect(result.decisionPolicy.unknown).toMatch(/human_review/);
  });
});

describe('evidence hashing convention', () => {
  it('uses canonical JSON so object key order does not change the hash', () => {
    const left = sha256CanonicalJson({ b: 2, a: { d: 4, c: 3 } });
    const right = sha256CanonicalJson({ a: { c: 3, d: 4 }, b: 2 });
    expect(left).toBe(right);
  });
});


describe('McpTelegraphVerificationController evidence authenticity tool', () => {
  it('lists and executes verify_evidence_authenticity without payment', async () => {
    const controller = new McpTelegraphVerificationController();
    const manifestRes = mockResponse();
    await controller.getManifest({} as Request, manifestRes.res);
    const manifest = manifestRes.state.body as { data: { tools: Array<{ name: string }> } };
    expect(manifest.data.tools.map((tool) => tool.name)).toContain('verify_evidence_authenticity');

    const executionRes = mockResponse();
    await controller.execute(
      {
        params: { tool: 'verify_evidence_authenticity' },
        body: { evidenceBundle: sealedBundle() },
      } as unknown as Request,
      executionRes.res,
    );
    const body = executionRes.state.body as {
      success: boolean;
      data: { executionMode: string; result: { trustLevel: string; valid: boolean } };
    };
    expect(body.success).toBe(true);
    expect(body.data.executionMode).toBe('local_deterministic_no_payment');
    expect(body.data.result).toMatchObject({
      valid: true,
      trustLevel: 'unsigned_hash_linked_evidence',
    });
  });

  it('rejects verify_evidence_authenticity without evidence input', async () => {
    const controller = new McpTelegraphVerificationController();
    const executionRes = mockResponse();
    await controller.execute(
      {
        params: { tool: 'verify_evidence_authenticity' },
        body: {},
      } as unknown as Request,
      executionRes.res,
    );
    expect(executionRes.state.statusCode).toBe(400);
  });
});

describe('McpTelegraphVerificationController verify_task_result tool', () => {
  it('lists verify_task_result and reports evidenceSigner metadata', async () => {
    const controller = new McpTelegraphVerificationController();
    const manifestRes = mockResponse();
    await controller.getManifest({} as Request, manifestRes.res);
    const manifest = manifestRes.state.body as {
      data: { tools: Array<{ name: string }>; evidenceSigner: { configured: boolean } };
    };
    expect(manifest.data.tools.map((tool) => tool.name)).toContain('verify_task_result');
    expect(manifest.data.evidenceSigner).toMatchObject({ configured: expect.any(Boolean) });
  });

  it('verifies a task result and attaches a CRE attestation', async () => {
    const controller = new McpTelegraphVerificationController();
    const res = mockResponse();
    await controller.execute(
      {
        params: { tool: 'verify_task_result' },
        body: {
          task: { id: 't1', objective: 'Screen a payout' },
          candidate: { decision: 'approve' },
          evidence: { checks: [{ name: 'sanctions', status: 'pass', required: true }] },
        },
      } as unknown as Request,
      res.res,
    );
    const body = res.state.body as {
      success: boolean;
      data: { result: { verdict: string; releaseAction: string; evidenceHash: string; attestation: { trustLevel: string } } };
    };
    expect(body.success).toBe(true);
    expect(body.data.result).toMatchObject({ verdict: 'correct', releaseAction: 'accept' });
    expect(body.data.result.evidenceHash).toMatch(/^[a-f0-9]{64}$/);
    expect(['signed_cre_artifact_untrusted_signer', 'unsigned_hash_linked_evidence']).toContain(
      body.data.result.attestation.trustLevel,
    );
  });

  it('signed attestation round-trips through verify_evidence_authenticity', async () => {
    const wallet = ethers.Wallet.createRandom();
    vi.stubEnv('EVIDENCE_SIGNING_KEY', wallet.privateKey);
    const controller = new McpTelegraphVerificationController();
    const res = mockResponse();
    await controller.execute(
      {
        params: { tool: 'verify_task_result' },
        body: { task: { objective: 'Screen a payout' }, candidate: {} },
      } as unknown as Request,
      res.res,
    );
    const result = (res.state.body as { data: { result: { attestation: { creArtifact: unknown; signer: string } } } })
      .data.result;
    expect(result.attestation.signer).toBe(wallet.address);

    const verifyRes = mockResponse();
    await controller.execute(
      {
        params: { tool: 'verify_evidence_authenticity' },
        body: { creArtifact: result.attestation.creArtifact, trustedSigners: [wallet.address] },
      } as unknown as Request,
      verifyRes.res,
    );
    const verified = (verifyRes.state.body as { data: { result: { trustLevel: string } } }).data.result;
    expect(verified.trustLevel).toBe('trusted_signed_cre_artifact');
    vi.unstubAllEnvs();
  });

  it('rejects missing task or candidate with 400', async () => {
    const controller = new McpTelegraphVerificationController();
    for (const body of [
      { candidate: {} },
      { task: { objective: '   ' }, candidate: {} },
      { task: { objective: 'ok' } },
    ]) {
      const res = mockResponse();
      await controller.execute(
        { params: { tool: 'verify_task_result' }, body } as unknown as Request,
        res.res,
      );
      expect(res.state.statusCode).toBe(400);
    }
  });
});
