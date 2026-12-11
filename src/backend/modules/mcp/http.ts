/**
 * Streamable HTTP transport for the spec-MCP rail, mounted at POST /api/mcp.
 *
 * Stateless by design: a fresh server+transport pair per request, no session
 * store — the tools are stateless domain-op adapters, so there is nothing a
 * session would add. Auth is whatever the upstream middleware established
 * (workspace API key or operator JWT); this layer only shapes it into an
 * McpAuthContext.
 */

import type { Request, Response } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createCognivernMcpServer } from "@backend/modules/mcp/server.js";
import type { McpAuthContext } from "@backend/modules/mcp/auth.js";
import { Logger } from "@backend/shared/logging/Logger.js";

const logger = new Logger("McpHttp");

function authContextFromRequest(req: Request): McpAuthContext | null {
  if (!req.workspaceId) return null;
  if (req.apiKeyRecord) {
    return {
      workspaceId: req.workspaceId,
      keyId: req.apiKeyRecord.keyId,
      scopes: req.apiKeyRecord.scopes,
    };
  }
  // JWT operator session — full access, same as the dashboard.
  return { workspaceId: req.workspaceId, scopes: null };
}

export async function handleMcpRequest(req: Request, res: Response): Promise<void> {
  const ctx = authContextFromRequest(req);
  if (!ctx) {
    res.status(401).json({
      success: false,
      error: "Authentication required. Provide a Bearer token or x-api-key header.",
    });
    return;
  }

  const server = createCognivernMcpServer(ctx);
  const transport = new StreamableHTTPServerTransport({
    // undefined generator = stateless mode: no mcp-session-id is issued or
    // required, each POST is self-contained.
    sessionIdGenerator: undefined,
  });

  res.on("close", () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    logger.warn("MCP request handling failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal error" },
        id: null,
      });
    }
  }
}

/** Streamable HTTP spec-politeness: stateless servers do not open SSE streams. */
export function handleMcpMethodNotAllowed(_req: Request, res: Response): void {
  res.status(405).json({
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message: "Method not allowed: this server is stateless; POST each JSON-RPC message.",
    },
    id: null,
  });
}
