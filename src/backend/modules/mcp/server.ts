/**
 * Spec-compliant MCP server for the Cognivern control plane.
 *
 * Thin adapter: every tool translates the protocol call into the same domain
 * ops the Capital UI and REST surface use. No policy, attribution, or evidence
 * logic lives here. See docs/MCP.md for the rail design rules.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FundedMandateService } from "@backend/services/governance/FundedMandateService.js";
import { OutcomeObservationService } from "@backend/services/governance/OutcomeObservationService.js";
import { StatementService } from "@backend/services/governance/StatementService.js";
import { PublishedStatementService } from "@backend/services/governance/PublishedStatementService.js";
import { syncMandateOutcomes } from "@backend/services/outcomes/GitHubOutcomeConnector.js";
import { WorkspaceDataService } from "@backend/services/WorkspaceDataService.js";
import {
  requireToolScope,
  type McpAuthContext,
} from "@backend/modules/mcp/auth.js";

export const MCP_SERVER_INFO = {
  name: "cognivern",
  version: "0.1.0",
} as const;

function jsonResult(data: unknown): {
  content: Array<{ type: "text"; text: string }>;
  structuredContent: Record<string, unknown>;
} {
  const payload = (data ?? {}) as Record<string, unknown>;
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    structuredContent: payload,
  };
}

/**
 * Build a server instance bound to one caller's auth context. In stateless
 * HTTP mode a fresh instance is created per request; in stdio mode one
 * instance serves the process lifetime. Either way the workspace and scopes
 * are fixed at construction — never read from tool arguments.
 */
export function createCognivernMcpServer(ctx: McpAuthContext): McpServer {
  const server = new McpServer({
    name: MCP_SERVER_INFO.name,
    version: MCP_SERVER_INFO.version,
  });

  server.registerTool(
    "mandate_list",
    {
      description:
        "List the workspace's funded mandates — bounded objectives with budget, " +
        "policy bindings, success metrics, and outcome sources. Returns the same " +
        "mandate objects as GET /api/mandates.",
      annotations: { readOnlyHint: true },
    },
    async () => {
      requireToolScope(ctx, "mandate_list");
      return jsonResult({ mandates: FundedMandateService.list(ctx.workspaceId) });
    },
  );

  server.registerTool(
    "mandate_get",
    {
      description:
        "Get one funded mandate by id, including budget-by-asset state, " +
        "settlement constraints, success metrics, and configured outcome sources. " +
        "Same payload as GET /api/mandates/:mandateId.",
      inputSchema: {
        mandateId: z.string().min(1).describe("The mandate id"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ mandateId }) => {
      requireToolScope(ctx, "mandate_get");
      const mandate = FundedMandateService.get(ctx.workspaceId, mandateId);
      if (!mandate) throw new Error(`Mandate not found: ${mandateId}`);
      return jsonResult({ mandate });
    },
  );

  server.registerTool(
    "spend_check",
    {
      description:
        "Evaluate a proposed agent action against the workspace's active " +
        "governance policies — deterministic rule evaluation, never a model " +
        "oracle. Returns allowed/decision/reasoning plus the per-policy checks. " +
        "Approved or held outcomes are recorded in the agent's spend history and " +
        "audit trail exactly as POST /api/governance/evaluate records them.",
      inputSchema: {
        agentId: z.string().min(1).describe("Workspace agent identifier"),
        action: z.object({
          type: z.string().min(1).describe("Action type, e.g. spend, api_call"),
          description: z.string().optional(),
          amount: z.number().nonnegative().optional(),
          currency: z.string().optional(),
        }),
        policyId: z
          .string()
          .min(1)
          .optional()
          .describe(
            "Evaluate only this active workspace policy; default evaluates all active policies",
          ),
      },
      // Not read-only: approved/held outcomes are recorded to spend history
      // and the audit trail. Never destructive — a denial changes nothing
      // beyond its own receipt.
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async ({ agentId, action, policyId }) => {
      requireToolScope(ctx, "spend_check");
      const evaluation = WorkspaceDataService.evaluateAction(ctx.workspaceId, {
        agentId,
        action: {
          type: action.type,
          description: action.description,
          amount: action.amount,
          currency: action.currency,
        },
        ...(policyId ? { policyId } : {}),
      });
      return jsonResult({ ...evaluation, agentId });
    },
  );

  server.registerTool(
    "outcome_list",
    {
      description:
        "List outcome observations ingested for a mandate — the evidence tier " +
        "(self_reported / system_observed / independently_verified), values, and " +
        "evidence references. Same payload as GET /api/mandates/:mandateId/outcomes.",
      inputSchema: {
        mandateId: z.string().min(1).describe("The mandate id"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ mandateId }) => {
      requireToolScope(ctx, "outcome_list");
      return jsonResult({
        outcomes: OutcomeObservationService.list(ctx.workspaceId, mandateId),
      });
    },
  );

  server.registerTool(
    "outcome_sync",
    {
      description:
        "Sync a mandate's configured outcome sources (GitHub merged-PR/commit " +
        "verification, Langfuse scores/traces) and ingest new observations. " +
        "Per-source failures are captured in the report rather than aborting. " +
        "Same operation as POST /api/mandates/:mandateId/outcomes/sync.",
      inputSchema: {
        mandateId: z.string().min(1).describe("The mandate id"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async ({ mandateId }) => {
      requireToolScope(ctx, "outcome_sync");
      const result = await syncMandateOutcomes(ctx.workspaceId, mandateId);
      return jsonResult(result as unknown as Record<string, unknown>);
    },
  );

  server.registerTool(
    "statement_preview",
    {
      description:
        "Generate the current statement candidate for a mandate: capital " +
        "consumption vs allocation, observed outcomes with evidence completeness, " +
        "known unknowns, and the content hash. Read-only — nothing is published. " +
        "Same computation as the Capital UI statement preview.",
      inputSchema: {
        mandateId: z.string().min(1).describe("The mandate id"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ mandateId }) => {
      requireToolScope(ctx, "statement_preview");
      const candidate = await StatementService.generateCandidate(
        ctx.workspaceId,
        mandateId,
      );
      return jsonResult(candidate as unknown as Record<string, unknown>);
    },
  );

  server.registerTool(
    "statement_export",
    {
      description:
        "Export a published mandate statement in redacted, shareable form — " +
        "operator commentary and internal identifiers stripped, export hash " +
        "embedded so the payload is verifiable standalone. Same payload as " +
        "GET /api/mandates/:mandateId/statements/:statementId/export.",
      inputSchema: {
        mandateId: z.string().min(1).describe("The mandate id"),
        statementId: z.string().min(1).describe("The published statement id"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ mandateId, statementId }) => {
      requireToolScope(ctx, "statement_export");
      const exported = PublishedStatementService.export(
        ctx.workspaceId,
        mandateId,
        statementId,
      );
      if (!exported) {
        throw new Error(
          `Published statement not found: ${statementId} on mandate ${mandateId}`,
        );
      }
      return jsonResult(exported as unknown as Record<string, unknown>);
    },
  );

  return server;
}
