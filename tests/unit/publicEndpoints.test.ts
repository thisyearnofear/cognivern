import { describe, it, expect } from 'vitest';
import { isPublicApiPath, PUBLIC_API_PATHS } from '@backend/middleware/publicEndpoints.js';

describe('publicEndpoints — auth bypass list', () => {
  it('does NOT bypass /events/stream', () => {
    // Regression guard: EventsController.streamEvents demands req.workspaceId,
    // which is populated by authMiddleware. Adding /events/stream here makes
    // the middleware skip JWT verification and the controller then 401s every
    // SSE connection. The middleware already handles the ?token= query-param
    // flow specifically for SSE paths.
    expect(isPublicApiPath('/events/stream')).toBe(false);
    expect(PUBLIC_API_PATHS.has('/events/stream')).toBe(false);
  });

  it('does NOT bypass /cre/runs/:runId/approval', () => {
    // Regression guard for commit 02e7e76: held spend approvals broadcast real
    // money; bypassing auth here lets any caller move funds from a scoped
    // wallet. The CreController additionally requires req.userId from the JWT.
    expect(isPublicApiPath('/cre/runs/:runId/approval')).toBe(false);
  });

  it('does NOT bypass credential-backed Cleanverse deposit lookups', () => {
    // Deposit lookup spends server-side Cleanverse quota and must require
    // the normal API/JWT authentication path.
    expect(isPublicApiPath('/cleanverse/deposit-address')).toBe(false);
    expect(PUBLIC_API_PATHS.has('/cleanverse/deposit-address')).toBe(false);
  });

  it('exposes sealed-bid capabilities without bypassing write protections', () => {
    expect(isPublicApiPath('/vendor/sealed-bid/capabilities')).toBe(true);
    expect(isPublicApiPath('/vendor/sealed-bid/rounds')).toBe(true);
    expect(isPublicApiPath('/vendor/sealed-bid/rounds/:roundId/approval')).toBe(false);
    // Withdraw/cancel/verify/stream are delegated-auth paths: the write routes
    // still carry sealedBidWriteAuth (sandbox/production gating) in the router.
    expect(isPublicApiPath('/vendor/sealed-bid/rounds/round-1/withdraw')).toBe(true);
    expect(isPublicApiPath('/vendor/sealed-bid/rounds/round-1/cancel')).toBe(true);
    expect(isPublicApiPath('/vendor/sealed-bid/rounds/round-1/verify')).toBe(true);
    expect(isPublicApiPath('/vendor/sealed-bid/stream')).toBe(true);
  });

  it('still bypasses the signed news webhook only', () => {
    expect(isPublicApiPath('/webhooks/chain-gpt-news')).toBe(true);
    expect(isPublicApiPath('/webhooks/holds')).toBe(false);
    expect(isPublicApiPath('/webhooks/holds/policy-1/release')).toBe(false);
    expect(isPublicApiPath('/webhooks/anything-else')).toBe(false);
  });

  it('does NOT bypass /intent', () => {
    expect(isPublicApiPath('/intent')).toBe(false);
    expect(isPublicApiPath('/intent/metrics')).toBe(false);
  });

  it('does NOT bypass /spend/scan', () => {
    // ChainGPT auditor credits — must require JWT / workspace API key.
    expect(isPublicApiPath('/spend/scan')).toBe(false);
    expect(PUBLIC_API_PATHS.has('/spend/scan')).toBe(false);
  });

  it('exposes only the bounded canonical miner surface', () => {
    expect(isPublicApiPath('/telegraph-miner/health')).toBe(true);
    expect(isPublicApiPath('/telegraph-miner.yaml')).toBe(true);
    expect(isPublicApiPath('/telegraph-miner/task-execution-quality')).toBe(true);
    expect(isPublicApiPath('/telegraph-miner/admin')).toBe(false);
    expect(isPublicApiPath('/telegraph')).toBe(false);
  });

  it('delegates supplier-assurance judging to conditional endpoint-scoped auth only', () => {
    expect(isPublicApiPath('/telegraph/supplier-assurance/cases')).toBe(true);
    expect(isPublicApiPath('/telegraph/supplier-assurance/run')).toBe(false);
    expect(isPublicApiPath('/telegraph/compliant-call')).toBe(false);
    expect(isPublicApiPath('/telegraph/call')).toBe(false);
  });

  it('still bypasses /health and /health/slo for monitoring', () => {
    expect(isPublicApiPath('/health')).toBe(true);
    expect(isPublicApiPath('/health/slo')).toBe(true);
  });
});
