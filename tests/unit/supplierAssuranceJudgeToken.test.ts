import { describe, expect, it } from 'vitest';
import type { Request } from 'express';
import {
  SUPPLIER_ASSURANCE_JUDGE_TOKEN_HEADER,
  hasSupplierAssuranceJudgeToken,
} from '@backend/middleware/supplierAssuranceJudgeToken.js';

function request(overrides: Record<string, unknown> = {}): Request {
  return {
    method: 'POST',
    path: '/telegraph/supplier-assurance/run',
    headers: { [SUPPLIER_ASSURANCE_JUDGE_TOKEN_HEADER]: 'caj_test_token' },
    ...overrides,
  } as Request;
}

describe('hasSupplierAssuranceJudgeToken', () => {
  it('matches only POSTs to the bounded runner carrying the judge-token header', () => {
    expect(hasSupplierAssuranceJudgeToken(request())).toBe(true);
    expect(hasSupplierAssuranceJudgeToken(request({ method: 'GET' }))).toBe(false);
    expect(hasSupplierAssuranceJudgeToken(request({ path: '/telegraph/compliant-call' }))).toBe(
      false,
    );
    expect(hasSupplierAssuranceJudgeToken(request({ headers: {} }))).toBe(false);
  });
});
