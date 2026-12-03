import { describe, expect, it, vi } from 'vitest';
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

  it('returns hashed deterministic evidence after the payment middleware passes', () => {
    const res = mockResponse();
    new MonadX402Controller().paidEvidence(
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

