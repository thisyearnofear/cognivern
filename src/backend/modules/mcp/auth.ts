/**
 * Auth context for the spec-MCP rail.
 *
 * One MCP endpoint carries every tool, so route-level scope enforcement
 * (keyScopes.ts) cannot discriminate; scopes are checked per tool inside the
 * adapter instead. Session (JWT) callers are operators and pass all scope
 * checks; API-key callers are checked against the scopes minted on their key.
 */

export interface McpAuthContext {
  workspaceId: string;
  keyId?: string;
  /** null = operator session (full access); otherwise the key's minted scopes. */
  scopes: string[] | null;
}

/** Tool → required scope. Mirrors keyScopes.ts posture for the same domain ops. */
export const MCP_TOOL_SCOPES: Record<string, string> = {
  mandate_list: "governance:read",
  mandate_get: "governance:read",
  outcome_list: "governance:read",
  statement_preview: "governance:read",
  statement_export: "governance:read",
  spend_check: "governance:write",
  outcome_sync: "governance:write",
};

export function requireToolScope(ctx: McpAuthContext, tool: string): void {
  const required = MCP_TOOL_SCOPES[tool];
  if (!required) return;
  if (ctx.scopes === null) return; // operator session
  if (!ctx.scopes.includes(required)) {
    throw new Error(
      `Insufficient scope: this key requires "${required}" to call ${tool}`,
    );
  }
}
