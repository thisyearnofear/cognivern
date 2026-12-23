/**
 * API Key Rate Limiter
 *
 * Per-caller rate limiting using persistent file-backed storage.
 * Each API key or endpoint-specific access token gets 50 requests/minute by
 * default. Counters survive server restarts.
 *
 * Usage:
 *   import { apiKeyRateLimit } from "@backend/middleware/apiKeyRateLimit.js";
 *   router.get("/data", apiKeyRateLimit, controller.getData);
 */

import type { Request, Response, NextFunction } from 'express';
import { createHash } from 'node:crypto';
import { rateLimitStore } from '@backend/shared/storage/RateLimitStore.js';
import { SUPPLIER_ASSURANCE_JUDGE_TOKEN_HEADER } from './supplierAssuranceJudgeToken.js';

const DEFAULT_LIMIT = 50;
const DEFAULT_WINDOW_MS = 60_000;

function getApiKeyId(req: Request): string | null {
  const judgeToken = req.headers[SUPPLIER_ASSURANCE_JUDGE_TOKEN_HEADER];
  if (typeof judgeToken === 'string' && judgeToken.trim()) {
    const digest = createHash('sha256').update(judgeToken.trim()).digest('hex').slice(0, 16);
    return `judge:${digest}`;
  }
  const key = req.headers['x-api-key'] as string | undefined;
  if (key) return `key:${key.slice(0, 8)}`;
  const authKey = (req as unknown as Record<string, unknown>).apiKeyId;
  if (typeof authKey === 'string') return `key:${authKey}`;
  return null;
}

export function apiKeyRateLimit(
  limit = DEFAULT_LIMIT,
  windowMs = DEFAULT_WINDOW_MS,
  options: { ipFallback?: boolean } = {},
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const keyId = getApiKeyId(req) ?? (options.ipFallback ? `ip:${req.ip ?? 'unknown'}` : null);

    if (!keyId) {
      next();
      return;
    }

    const now = Date.now();
    const window = await rateLimitStore.getWindow(keyId);

    let entry: { count: number; resetAt: number };
    if (!window) {
      entry = { count: 0, resetAt: now + windowMs };
    } else {
      entry = window;
    }

    entry.count++;

    const remaining = Math.max(0, limit - entry.count);
    const retryAfter = Math.ceil((entry.resetAt - now) / 1000);

    res.setHeader('X-RateLimit-Limit', limit);
    res.setHeader('X-RateLimit-Remaining', remaining);
    res.setHeader('X-RateLimit-Reset', Math.ceil(entry.resetAt / 1000));

    rateLimitStore.setWindow(keyId, entry, windowMs * 2).catch(() => {});

    if (entry.count > limit) {
      res.setHeader('Retry-After', retryAfter);
      res.status(429).json({
        success: false,
        error: 'Rate limit exceeded',
        retryAfter,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    next();
  };
}
