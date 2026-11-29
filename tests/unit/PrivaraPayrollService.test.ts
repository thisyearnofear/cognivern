import { afterEach, describe, expect, it } from 'vitest';
import { PayrollController } from '@backend/modules/api/controllers/PayrollController.js';
import { PrivaraPayrollService } from '@backend/services/blockchain/PrivaraPayrollService.js';

function responseMock() {
  const res = {
    statusCode: 0,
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
  return res;
}

describe('Privara payroll availability', () => {
  afterEach(() => {
    delete process.env.PRIVARA_ENABLED;
  });

  it('does not simulate a confidential transfer when the SDK is unavailable', async () => {
    const service = new PrivaraPayrollService({ privateKey: '0xabc' });

    await expect(
      service.executeConfidentialPayroll({
        decisionId: 'decision-1',
        contractorWallet: '0x0000000000000000000000000000000000000001',
        amountUsd: 1,
        currency: 'USDC',
      }),
    ).rejects.toThrow('Privara payroll SDK is unavailable');
  });

  it('returns 503 without touching payroll execution when disabled', async () => {
    delete process.env.PRIVARA_ENABLED;
    const service = new PrivaraPayrollService({ privateKey: '0xabc' });
    const controller = new PayrollController(service);
    const res = responseMock();

    await controller.executeConfidentialPayroll({ body: {} } as never, res as never);

    expect(res.statusCode).toBe(503);
    expect(res.body).toMatchObject({
      success: false,
      error: 'Privara payroll is disabled',
    });
  });

  it('returns 503 rather than simulated success when enabled but unavailable', async () => {
    process.env.PRIVARA_ENABLED = 'true';
    const service = new PrivaraPayrollService({ privateKey: '0xabc' });
    const controller = new PayrollController(service);
    const res = responseMock();

    await controller.executeConfidentialPayroll(
      {
        body: {
          decisionId: 'decision-1',
          contractorWallet: '0x0000000000000000000000000000000000000001',
          amountUsd: 1,
          currency: 'USDC',
        },
      } as never,
      res as never,
    );

    expect(res.statusCode).toBe(503);
    expect(res.body).toMatchObject({
      success: false,
      error: 'Privara payroll SDK is unavailable',
    });
  });
});
