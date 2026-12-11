/**
 * Stdio transport entrypoint — for MCP hosts running on the operator's own
 * machine against their own deployment's data (self-hosters, local dev).
 *
 * Auth is the same model as HTTP: a workspace API key, resolved against the
 * deployment's database. There is no second auth path.
 *
 *   COGNIVERN_API_KEY=cvn_... pnpm mcp:stdio
 *
 * Host config (e.g. Claude Code / Cursor) then points at the command, e.g.:
 *   { "command": "pnpm", "args": ["--dir", "/path/to/cognivern", "mcp:stdio"],
 *     "env": { "COGNIVERN_API_KEY": "cvn_..." } }
 */

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createCognivernMcpServer } from "@backend/modules/mcp/server.js";
import { resolveApiKeyRecord } from "@backend/modules/api/controllers/ApiKeyController.js";

async function main(): Promise<void> {
  const apiKey = process.env.COGNIVERN_API_KEY;
  if (!apiKey) {
    console.error(
      "COGNIVERN_API_KEY is required — mint a workspace key in the dashboard " +
        "and pass it to the host environment.",
    );
    process.exit(1);
  }
  const record = resolveApiKeyRecord(apiKey);
  if (!record) {
    console.error("COGNIVERN_API_KEY is invalid or revoked.");
    process.exit(1);
  }

  const server = createCognivernMcpServer({
    workspaceId: record.workspaceId,
    keyId: record.keyId,
    scopes: record.scopes,
  });
  await server.connect(new StdioServerTransport());
  // The transport owns stdout; nothing else may write to it. Lifecycle ends
  // when the host closes stdin.
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
