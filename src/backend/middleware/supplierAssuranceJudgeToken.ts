import type { Request } from 'express';

export const SUPPLIER_ASSURANCE_JUDGE_TOKEN_HEADER = 'x-supplier-assurance-judge-token';

/**
 * The judge-token path is the one delegated-auth exception that must bypass
 * workspace middleware only when the endpoint-specific credential is present.
 * Workspace keys and JWTs on the same route continue through the normal auth
 * middleware so existing callers do not lose workspace context.
 */
const JUDGE_PATHS =
  /^\/telegraph\/supplier-assurance\/(run|agent-runs|agent-runs\/[0-9a-f-]{36}\/replies)$/;

export function hasSupplierAssuranceJudgeToken(req: Request): boolean {
  const token = req.headers[SUPPLIER_ASSURANCE_JUDGE_TOKEN_HEADER];
  return (
    req.method === 'POST' &&
    JUDGE_PATHS.test(req.path) &&
    typeof token === 'string' &&
    token.trim().length > 0
  );
}
