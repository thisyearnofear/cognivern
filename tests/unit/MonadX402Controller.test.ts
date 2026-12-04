import { describe, expect, it, vi } from 'vitest';
import { ethers } from 'ethers';
import {
  MONAD_X402_DEFAULTS,
  MonadX402Controller,
  monadX402Config,
} from '@backend/modules/api/controllers/MonadX402Controller.js';

function mockResponse() {
  return {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  };
}

describe('MonadX402Controller', () => {
  it('uses the documented Monad testnet defaults', () => {
    const config = monadX402Config({});
    expect(config).toMatchObject({
      enabled: false,
      network: 'eip155:10143',
      facilitator: 'https://x402-facilitator.molandak.org',
      asset: MONAD_X402_DEFAULTS.usdc,
      amount: '1000',
      environment: 'testnet',
    });
  });

  it('fails closed until a pay-to address is configured', () => {
    vi.stubEnv('MONAD_X402_PAY_TO', '');
    const res = mockResponse();
    new MonadX402Controller().getConfig({} as never, res as never);
    expect(res.statusCode).toBe(503);
    expect((res.body as { error?: string }).error).toContain('MONAD_X402_PAY_TO');
  });

  it('returns hashed deterministic evidence after the payment middleware passes', async () => {
    const res = mockResponse();
    await new MonadX402Controller().paidEvidence(
      {
        body: {
          supplier: { name: 'Example Supplier' },
          payment: { amountUsd: 6000 },
          humanApproval: { approved: true, reviewReference: 'test-review' },
        },
      } as never,
      res as never,
    );
    const body = res.body as { success: boolean; data: Record<string, unknown> };
    expect(body.success).toBe(true);
    expect(body.data.executionMode).toBe('deterministic_assurance_after_x402_verification');
    expect(body.data.evidenceHash).toMatch(/^[a-f0-9]{64}$/);
    expect(body.data.network).toBe('eip155:10143');
    expect(body.data.artifactType).toBe('monad_x402_supplier_payment_assurance');
    const decision = (body.data.assessment as { decision?: { decision?: string; reasons?: string[] } }).decision;
    expect(decision?.decision).toBe('hold');
    expect(decision?.reasons).not.toContain('high_value_payment_requires_human_approval');
  });
});


describe('MonadX402Controller evidence signing and task_verification mode', () => {
  it('exposes supportedModes and evidenceSigner in getConfig', () => {
    const res = mockResponse();
    new MonadX402Controller().getConfig({} as never, res as never);
    const body = res.body as {
      data: { supportedModes: string[]; evidenceSigner: { configured: boolean } };
    };
    expect(body.data.supportedModes).toEqual([
      'supplier_payment_assurance',
      'task_verification',
    ]);
    expect(body.data.evidenceSigner).toMatchObject({ configured: expect.any(Boolean) });
  });

  it('attaches an EIP-191 signed attestation to supplier-payment evidence', async () => {
    const wallet = ethers.Wallet.createRandom();
    vi.stubEnv('EVIDENCE_SIGNING_KEY', wallet.privateKey);
    const res = mockResponse();
    await new MonadX402Controller().paidEvidence(
      {
        body: {
          supplier: { name: 'Example Supplier' },
          payment: { amountUsd: 6000 },
          humanApproval: { approved: true },
        },
      } as never,
      res as never,
    );
    const body = res.body as {
      success: boolean;
      data: { attestation: { signed: boolean; signer: string; trustLevel: string; creArtifact: unknown } };
    };
    expect(body.success).toBe(true);
    expect(body.data.attestation).toMatchObject({
      signed: true,
      signer: wallet.address,
      trustLevel: 'signed_cre_artifact_untrusted_signer',
    });
    vi.unstubAllEnvs();
  });

  it('evaluates a task result in task_verification mode', async () => {
    const res = mockResponse();
    await new MonadX402Controller().paidEvidence(
      {
        body: {
          mode: 'task_verification',
          task: { id: 't1', objective: 'Screen a payout' },
          candidate: { decision: 'approve' },
          evidence: { checks: [{ name: 'sanctions', status: 'pass', required: true }] },
        },
      } as never,
      res as never,
    );
    const body = res.body as {
      success: boolean;
      data: {
        artifactType: string;
        executionMode: string;
        evidenceHash: string;
        attestation: { trustLevel: string };
        verification: { verdict: string; releaseAction: string };
      };
    };
    expect(body.success).toBe(true);
    expect(body.data.artifactType).toBe('monad_x402_task_verification');
    expect(body.data.executionMode).toBe('deterministic_verification_after_x402_verification');
    expect(body.data.verification).toMatchObject({ verdict: 'correct', releaseAction: 'accept' });
    expect(body.data.evidenceHash).toMatch(/^[a-f0-9]{64}$/);
    expect(['signed_cre_artifact_untrusted_signer', 'unsigned_hash_linked_evidence']).toContain(
      body.data.attestation.trustLevel,
    );
  });

  it('rejects task_verification mode without task.objective or candidate', async () => {
    for (const payload of [
      { mode: 'task_verification', candidate: {} },
      { mode: 'task_verification', task: { objective: '  ' }, candidate: {} },
      { mode: 'task_verification', task: { objective: 'ok' } },
    ]) {
      const res = mockResponse();
      await new MonadX402Controller().paidEvidence({ body: payload } as never, res as never);
      expect(res.statusCode).toBe(400);
      expect((res.body as { success: boolean }).success).toBe(false);
    }
  });
});
