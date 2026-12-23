/**
 * Single source of truth for HTTP endpoints that bypass workspace-level auth.
 *
 * Why this exists:
 *   Two middlewares sit in front of the /api router:
 *     - `apiKeyMiddleware` (in ApiModule) — validates x-api-key (legacy or cvn_)
 *     - `authMiddleware` (this folder)   — validates JWT Bearer
 *
 *   Each previously kept its own list of "public" paths. They drifted:
 *   `apiKeyMiddleware` declared ~30 paths public (skipping the x-api-key check),
 *   but `authMiddleware` then demanded a JWT for the same paths, so requests
 *   with only an x-api-key (or no auth at all on per-resource paths like
 *   /api/spend) were rejected.
 *
 *   Endpoints in this list are the per-resource kind: the controller (or a
 *   service it calls) is responsible for the actual auth. For /api/spend that
 *   is the OWS scoped key in `x-ows-scoped-access`. /api/agents etc. remain
 *   intentionally public (landing pages); tenant data like /api/audit/logs is
 *   NOT public and requires a workspace key or JWT.
 *
 *   Anything NOT in this list still requires either:
 *     - a valid `x-api-key` (validated by apiKeyMiddleware) which sets
 *       `req.workspaceId`, or
 *     - a valid JWT Bearer (validated by authMiddleware).
 *
 *   When adding a new path here, confirm the route's controller enforces its
 *   own per-resource auth. Public in this module normally does NOT mean
 *   unauthenticated; it means workspace-tier auth is delegated. The only
 *   intentional exception is the explicitly documented canonical Telegraph
 *   miner surface: network validators cannot carry workspace credentials, so
 *   those few routes must remain deterministic, input-bounded, rate-limited,
 *   and completely tenant-independent.
 */
export const PUBLIC_API_PATHS: ReadonlySet<string> = new Set([
  '/health',
  '/health/slo',
  '/dashboard/bundle',
  '/agents',
  '/agents/unified',
  '/agents/connections',
  '/agents/governance/status',
  '/agents/governance/decisions',
  '/agents/portfolio/status',
  '/agents/portfolio/decisions',
  // Tenant audit and insights data must be authenticated and scoped to a
  // workspace. They are intentionally NOT public — unauthenticated or
  // invalid-token requests must not fall through to global CRE data.
  // '/audit/logs',
  // '/audit/insights',
  '/governance/policies',
  '/governance/proof-info',
  '/spendos/status',
  '/spendos/decisions',
  '/metrics/ux-summary',
  '/metrics/ux-events',
  '/observability/status',
  '/observability/metrics',
  // Tenant CRE run data must be authenticated and scoped to a workspace.
  // '/cre/runs',
  '/cre/projects',
  // '/cre/forecast',
  // '/cre/runs/:runId/retry',
  // Read-only execution reconciliation still requires the operator JWT; it
  // is intentionally not public because it exposes provider execution data.
  // NOTE: /cre/runs/:runId/approval is NOT in this list. Held spend runs are
  // resumed through this endpoint and broadcast real money; an unauthenticated
  // approval would let any caller move funds from a scoped wallet. The
  // controller additionally requires req.userId (operator JWT) for the spend
  // branch — see CreController.submitApproval. This mirrors the /api/spend
  // hardening from commit 432e10c.
  '/spend',
  '/spend/encrypted',
  '/spend/status',
  // /spend/scan burns ChainGPT auditor credits — requires JWT or workspace API key.
  // '/spend/scan',
  '/cleanverse/status',
  '/cleanverse/screen',
  '/projects',
  '/projects/:projectId/usage',
  '/projects/:projectId/tokens',
  '/fhenix/status',
  '/flare/status',
  '/fhenix/encrypt',
  '/fhenix/decrypt',
  // /intent and /intent/metrics require JWT or a workspace API key. Tenant
  // data is derived from req.workspaceId, never from the request body.
  // Auth endpoints must be public — you can't require auth to create an account.
  '/auth/nonce',
  '/auth/verify',
  '/auth/register',
  '/auth/login',
  '/auth/verify-email',
  '/auth/forgot-password',
  '/auth/reset-password',
  // Refresh validates the Bearer itself (allows recently-expired JWTs).
  '/auth/refresh',
  // MCP tool manifest and governance check are public for agent discovery.
  '/mcp/governance-check',
  '/mcp/telegraph-verification',
  '/mcp/telegraph-verification/:tool',
  '/mcp/telegraph-verification/monad-x402',
  '/mcp/telegraph-verification/monad-x402/evidence',
  // The supplier-assurance case list is static canonical metadata already
  // shown on the public demo page. The run endpoint is intentionally not in
  // this list: workspace keys and JWTs must keep their normal auth context,
  // while endpoint-scoped judge-token requests are bypassed conditionally by
  // supplierAssuranceJudgeToken.ts and validated inside the controller.
  '/telegraph/supplier-assurance/cases',
  // Canonical miner endpoints must be callable by Telegraph validators without
  // workspace credentials. They are deterministic and tenant-independent.
  '/telegraph-miner/health',
  '/telegraph-miner.yaml',
  '/telegraph-miner/task-execution-quality',
  // OpenAPI spec is public so external agents can self-discover the API.
  '/docs/openapi.json',
  // Sealed-bid vendor selection — vendors submit bids without workspace auth.
  // The controller manages round state and bid encryption internally.
  '/vendor/sealed-bid/capabilities',
  '/vendor/sealed-bid/rounds',
  '/vendor/sealed-bid/rounds/:roundId',
  '/vendor/sealed-bid/rounds/:roundId/party-view',
  '/vendor/sealed-bid/rounds/:roundId/bid',
  '/vendor/sealed-bid/rounds/:roundId/close',
  '/vendor/sealed-bid/rounds/:roundId/reveal',
  '/vendor/sealed-bid/rounds/:roundId/withdraw',
  '/vendor/sealed-bid/rounds/:roundId/cancel',
  '/vendor/sealed-bid/rounds/:roundId/verify',
  '/vendor/sealed-bid/stream',
  // Speech transcription is used by the frontend without workspace auth.
  '/speech/transcribe',
  // Provider news webhook is signature-authenticated (raw-body HMAC), not JWT.
  // List/release of holds are operator actions and are intentionally NOT public.
  '/webhooks/chain-gpt-news',
  // NOTE: /events/stream is NOT in this list. EventsController demands
  // req.workspaceId, which is populated by authMiddleware from the JWT
  // payload. Bypassing the middleware here would skip that population and
  // every SSE connection would 401. The middleware already supports the
  // ?token=<jwt> query-param flow specifically for SSE (EventSource can't
  // set Authorization headers) — see authMiddleware.ts queryToken logic.
]);

/**
 * Returns true if the given request path is in the public list, or matches a
 * parameterized public path pattern (e.g. /vendor/sealed-bid/rounds/:roundId/bid).
 */
export function isPublicApiPath(path: string): boolean {
  if (PUBLIC_API_PATHS.has(path)) return true;
  // Check parameterized patterns — replace :param segments with wildcards
  for (const pattern of PUBLIC_API_PATHS) {
    if (pattern.includes(':')) {
      const regex = new RegExp('^' + pattern.replace(/:[^/]+/g, '[^/]+') + '$');
      if (regex.test(path)) return true;
    }
  }
  return false;
}
