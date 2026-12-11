import { beforeAll, afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dbPath = path.join(os.tmpdir(), `cognivern-mcp-${process.pid}-${Date.now()}.db`);
const runsPath = path.join(os.tmpdir(), `cognivern-mcp-runs-${process.pid}-${Date.now()}.jsonl`);
process.env.DB_PATH = dbPath;
process.env.CRE_RUNS_FILE = runsPath;
process.env.MONGODB_URI = "";

const { getDb, closeDb } = await import("@backend/db/index.js");
const { FundedMandateService } = await import("@backend/services/governance/FundedMandateService.js");
const { createCognivernMcpServer } = await import("@backend/modules/mcp/server.js");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");

const WORKSPACE = "mcp-test-workspace";
let mandateId = "";

type TestClient = InstanceType<typeof Client>;

async function connectClient(ctx: {
  workspaceId: string;
  scopes: string[] | null;
}): Promise<TestClient> {
  const server = createCognivernMcpServer(ctx);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "mcp-test-client", version: "0.0.1" });
  await Promise.all([
    client.connect(clientTransport),
    server.connect(serverTransport),
  ]);
  return client;
}

const fullKeyCtx = { workspaceId: WORKSPACE, scopes: ["governance:read", "governance:write"] };
const readOnlyKeyCtx = { workspaceId: WORKSPACE, scopes: ["governance:read"] };
const foreignWorkspaceCtx = { workspaceId: "mcp-other-workspace", scopes: ["governance:read", "governance:write"] };

function textOf(result: Awaited<ReturnType<TestClient["callTool"]>>): string {
  const block = (result.content as Array<{ type: string; text?: string }>)[0];
  expect(block.type).toBe("text");
  return block.text ?? "";
}

beforeAll(() => {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare("INSERT OR IGNORE INTO users (id, created_at, last_login_at) VALUES (?, ?, ?)").run(
    "user-mcp-test",
    now,
    now,
  );
  for (const workspaceId of [WORKSPACE, "mcp-other-workspace"]) {
    db.prepare(
      "INSERT OR IGNORE INTO workspaces (id, name, owner_id, tier, created_at, updated_at) VALUES (?, ?, ?, 'live', ?, ?)",
    ).run(workspaceId, workspaceId, "user-mcp-test", now, now);
  }
  db.prepare(
    "INSERT OR IGNORE INTO workspace_agents (id, workspace_id, name, role, chain, budget, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).run("agent-mcp-1", WORKSPACE, "MCP Agent", "operator", "evm", "$1,000", now, now);
  db.prepare(
    "INSERT OR IGNORE INTO workspace_policies (id, workspace_id, name, type, rules, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)",
  ).run(
    "policy-mcp-1",
    WORKSPACE,
    "Spend ceiling",
    "budget",
    JSON.stringify([{ condition: "amount > 100", action: "deny" }]),
    now,
    now,
  );

  const mandate = FundedMandateService.create(WORKSPACE, {
    name: "MCP pilot",
    objective: "Prove governed agent access over MCP",
    agentIds: ["agent-mcp-1"],
    policyIds: ["policy-mcp-1"],
    status: "active",
    budget: { byAsset: { USDC: { authorizedAmount: "1000000", pendingAmount: "0" } } },
  });
  mandateId = mandate.id;
});

afterAll(() => {
  closeDb();
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      fs.unlinkSync(`${dbPath}${suffix}`);
    } catch {
      // ignore sqlite cleanup races
    }
  }
  try {
    fs.unlinkSync(runsPath);
  } catch {
    // ignore
  }
});

describe("spec-MCP server", () => {
  it("lists the v1 tool surface over the protocol", async () => {
    const client = await connectClient(fullKeyCtx);
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "mandate_get",
      "mandate_list",
      "outcome_list",
      "outcome_sync",
      "spend_check",
      "statement_export",
      "statement_preview",
    ]);
    const listTool = tools.find((t) => t.name === "mandate_list");
    expect(listTool?.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((t) => t.name === "spend_check")?.annotations?.readOnlyHint).toBeFalsy();
    await client.close();
  });

  it("mandate_list returns exactly what the REST domain op returns", async () => {
    const client = await connectClient(fullKeyCtx);
    const result = await client.callTool({ name: "mandate_list", arguments: {} });
    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(textOf(result));
    expect(parsed.mandates).toEqual(FundedMandateService.list(WORKSPACE));
    await client.close();
  });

  it("mandate_get enforces workspace isolation", async () => {
    const client = await connectClient(foreignWorkspaceCtx);
    const result = await client.callTool({
      name: "mandate_get",
      arguments: { mandateId },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/not found/i);
    await client.close();
  });

  it("spend_check approves within policy and denies over the ceiling, deterministically", async () => {
    const client = await connectClient(fullKeyCtx);

    const small = await client.callTool({
      name: "spend_check",
      arguments: { agentId: "agent-mcp-1", action: { type: "spend", amount: 50, currency: "USDC" } },
    });
    expect(small.isError).toBeFalsy();
    const smallParsed = JSON.parse(textOf(small));
    expect(smallParsed.allowed).toBe(true);

    const large = await client.callTool({
      name: "spend_check",
      arguments: { agentId: "agent-mcp-1", action: { type: "spend", amount: 500, currency: "USDC" } },
    });
    const largeParsed = JSON.parse(textOf(large));
    expect(largeParsed.allowed).toBe(false);
    expect(JSON.stringify(largeParsed.policyChecks)).toMatch(/exceeds threshold/i);
    await client.close();
  });

  it("rejects mutating tools for read-only keys with a scope error", async () => {
    const client = await connectClient(readOnlyKeyCtx);
    // read tools pass
    const read = await client.callTool({ name: "mandate_list", arguments: {} });
    expect(read.isError).toBeFalsy();
    // mutating tools fail closed
    const write = await client.callTool({
      name: "spend_check",
      arguments: { agentId: "agent-mcp-1", action: { type: "spend", amount: 10 } },
    });
    expect(write.isError).toBe(true);
    expect(textOf(write)).toMatch(/insufficient scope/i);
    await client.close();
  });

  it("outcome_list returns empty state honestly and outcome_sync fails without sources", async () => {
    const client = await connectClient(fullKeyCtx);
    const list = await client.callTool({ name: "outcome_list", arguments: { mandateId } });
    expect(list.isError).toBeFalsy();
    expect(JSON.parse(textOf(list)).outcomes).toEqual([]);

    const sync = await client.callTool({ name: "outcome_sync", arguments: { mandateId } });
    expect(sync.isError).toBe(true);
    expect(textOf(sync)).toMatch(/no outcome sources/i);
    await client.close();
  });

  it("statement_preview produces a content-hashed candidate without publishing", async () => {
    const client = await connectClient(fullKeyCtx);
    const result = await client.callTool({ name: "statement_preview", arguments: { mandateId } });
    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(textOf(result));
    expect(parsed.statementId).toBe("candidate");
    expect(typeof parsed.contentHash).toBe("string");
    expect(parsed.mandate.id).toBe(mandateId);
    await client.close();
  });

  it("statement_export errors cleanly for unpublished statements", async () => {
    const client = await connectClient(fullKeyCtx);
    const result = await client.callTool({
      name: "statement_export",
      arguments: { mandateId, statementId: "statement-nonexistent" },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/not found/i);
    await client.close();
  });
});
