import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import {
  PrivaraPayrollService,
  PrivaraRailUnavailableError,
} from '../../src/backend/services/blockchain/PrivaraPayrollService.js';
import { PayrollController } from '../../src/backend/modules/api/controllers/PayrollController.js';

function mockResponse() {
  const state: { statusCode: number; body?: any } = { statusCode: 200 };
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

describe('Privara payroll fail-closed behavior', () => {
  it('refuses to fabricate a payroll execution when the SDK is unavailable', async () => {
    const service = new PrivaraPayrollService({ privateKey: '' });

    await expect(
      service.executeConfidentialPayroll({
        decisionId: 'decision-1',
        contractorWallet: '0x0000000000000000000000000000000000000001',
        amountUsd: 25,
        currency: 'USDC',
      }),
    ).rejects.toMatchObject({
      name: 'PrivaraRailUnavailableError',
      code: 'PRIVARA_RAIL_UNAVAILABLE',
    });
  });

  it('maps the unavailable rail to a 503 instead of a simulated success', async () => {
    const payrollService = {
      executeConfidentialPayroll: vi.fn().mockRejectedValue(new PrivaraRailUnavailableError()),
    };
    const controller = new PayrollController(payrollService as any);
    const { res, state } = mockResponse();

    await controller.executeConfidentialPayroll(
      {
        body: {
          decisionId: 'decision-1',
          contractorWallet: '0x0000000000000000000000000000000000000001',
          amountUsd: 25,
          currency: 'USDC',
        },
      } as Request,
      res,
    );

    expect(state.statusCode).toBe(503);
    expect(state.body).toMatchObject({
      success: false,
      code: 'PRIVARA_RAIL_UNAVAILABLE',
    });
    expect(state.body.error).toContain('unsupported');
  });
});
