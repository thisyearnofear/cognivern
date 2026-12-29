/**
 * Access control and governed evidence purchase shared by the bounded
 * supplier-assurance runner and the supplier agent, so their spend authority
 * rules cannot drift apart.
 */
import type { Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import type { JsonObject } from '@backend/services/telegraph/supplierAssuranceRunner.js';
import { SUPPLIER_ASSURANCE_JUDGE_TOKEN_HEADER } from '@backend/middleware/supplierAssuranceJudgeToken.js';

export function selfBaseUrl(): string {
  const configured = process.env.COGNIVERN_SELF_BASE_URL?.replace(/\/$/, '');
  if (configured) return configured;
  return `http://127.0.0.1:${process.env.PORT ?? 3001}`;
}

function forwardedAuthHeaders(req: Request): Record<string, string> {
  const apiKey = req.headers['x-api-key'];
  if (typeof apiKey === 'string' && apiKey.trim()) {
    return { 'x-api-key': apiKey.trim() };
  }
  const authorization = req.headers.authorization;
  if (typeof authorization === 'string' && authorization.trim()) {
    return { authorization };
  }
  return {};
}

function suppliedJudgeToken(req: Request): string | null {
  const token = req.headers[SUPPLIER_ASSURANCE_JUDGE_TOKEN_HEADER];
  return typeof token === 'string' && token.trim() ? token.trim() : null;
}

function secretMatches(supplied: string, expected: string): boolean {
  const suppliedBuffer = Buffer.from(supplied);
  const expectedBuffer = Buffer.from(expected);
  return (
    suppliedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(suppliedBuffer, expectedBuffer)
  );
}

async function readJsonResponse(response: globalThis.Response): Promise<unknown> {
  const text = await response.text();
  try {
    return text === '' ? {} : JSON.parse(text);
  } catch {
    return { rawText: text.slice(0, 500) };
  }
}

/** Returns the credentials to spend with, or null after writing the refusal. */
export function resolveRunnerAccess(req: Request, res: Response): Record<string, string> | null {
  const refuse = (status: number, body: Record<string, unknown>) => {
    res.status(status).json({ success: false, ...body });
    return null;
  };
  const judgeToken = suppliedJudgeToken(req);
  const configuredJudgeToken = process.env.SUPPLIER_ASSURANCE_JUDGE_TOKEN?.trim();
  const usesJudgeToken = Boolean(
    judgeToken && configuredJudgeToken && secretMatches(judgeToken, configuredJudgeToken),
  );
  if (judgeToken && !usesJudgeToken) {
    return refuse(401, { error: 'Invalid supplier-assurance judge access token' });
  }
  if (usesJudgeToken) {
    const serviceApiKey =
      process.env.SUPPLIER_ASSURANCE_SERVICE_API_KEY?.trim() ||
      process.env.COGNIVERN_SERVICE_API_KEY?.trim();
    if (!serviceApiKey) {
      return refuse(503, {
        error: 'Supplier-assurance judge access is not fully configured on this deployment',
      });
    }
    return { 'x-api-key': serviceApiKey };
  }
  if (!req.workspaceId) return refuse(401, { error: 'Workspace authentication required' });
  // Enforce the spend scope locally as well as in keyScopes: these endpoints
  // are convenience orchestrators over compliant-call, so a read-only key
  // must not gain purchase authority merely because the runner is new.
  if (req.apiKeyRecord && !req.apiKeyRecord.scopes.includes('spend:execute')) {
    return refuse(403, {
      error: 'Insufficient scope: this key requires "spend:execute"',
      required: 'spend:execute',
    });
  }
  const authHeaders = forwardedAuthHeaders(req);
  if (Object.keys(authHeaders).length === 0) {
    return refuse(401, { error: 'Workspace credential required' });
  }
  return authHeaders;
}

export function createCompliantCall(authHeaders: Record<string, string>, idempotencyPrefix: string) {
  const baseUrl = selfBaseUrl();
  return async (body: JsonObject, step: number): Promise<unknown> => {
    const response = await fetch(`${baseUrl}/api/telegraph/compliant-call`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': `${idempotencyPrefix}-step-${step}`,
        ...authHeaders,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    });
    const parsed = await readJsonResponse(response);
    if (!response.ok) {
      const upstreamError =
        typeof parsed === 'object' && parsed !== null && 'error' in parsed
          ? String((parsed as { error?: unknown }).error).slice(0, 300)
          : `HTTP ${response.status}`;
      throw new Error(`evidence purchase ${step} failed: ${upstreamError}`);
    }
    return parsed;
  };
}
