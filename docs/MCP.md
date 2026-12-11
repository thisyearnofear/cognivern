# MCP rail — spec-compliant agent interface for the control plane

> Durable rail doc. The hackathon that pulled this forward lives in
> [`history/AGENT_STACK_48.md`](./history/AGENT_STACK_48.md); planning context in
> [`OUTCOME_EVIDENCE_PLAN.md`](./OUTCOME_EVIDENCE_PLAN.md) Milestone C.

## What this rail is

A **spec-compliant Model Context Protocol server** that exposes Cognivern's
mandate / policy / outcome domain ops to any MCP host (Claude, Cursor, Mistral
Vibe, Codex, custom orchestrators). It is the fourth agent surface from
["Four surfaces, one domain layer"](./OUTCOME_EVIDENCE_PLAN.md): Capital UI,
REST + API keys, server MCP, WebMCP — all adapters over the same domain ops,
no forked business logic.

An agent that can list mandates, check a proposed spend against policy, sync
outcomes, and read a published statement is an agent that can operate **under
governance** from inside whatever host the operator already uses. That is the
funded-mandate loop's missing distribution surface: the control plane stops
being a destination and becomes a tool every agent already knows how to call.

## What already exists (and is not this)

- `POST /api/mcp/governance-check` — a bespoke HTTP tool endpoint in the
  healthcare-marketplace format (Agents Assemble). Keep it; it is a product
  rail for that marketplace. It is **not** the MCP protocol.
- `/api/mcp/telegraph-verification` — same shape for the Telegraph rail.
- `MCPClientService` — a bespoke SSE marketplace client, unrelated to the
  protocol spec.
- WebMCP `get_mandate_review` — in-browser, live-tab-only, read-only.

The gap Milestone C fills: no endpoint today speaks JSON-RPC 2.0
`initialize` / `tools/list` / `tools/call` over stdio or Streamable HTTP, so
no off-the-shelf MCP host can actually attach.

## Design rules

1. **Spec-first, host-agnostic.** Implement the MCP protocol as specified at
   modelcontextprotocol.io — stdio transport for local agents, Streamable HTTP
   for remote/headless. Nothing in the server may assume a specific host,
   registry, sandbox, or model vendor.
2. **Thin adapter.** The MCP server translates protocol messages into the same
   domain ops the Capital UI and REST surface use. Policy evaluation,
   attribution, and evidence logic never live in the adapter. Complexity
   belongs at the adapter boundary; orchestration stays pure.
3. **Domain verbs, not vendor brands.** Tools are named for mandate / policy /
   outcome / evidence verbs (`mandate_list`, `spend_check`, `outcome_sync`,
   `statement_preview`…), never for rails or sponsors — the existing
   rail-agnostic rule applies unchanged.
4. **Auth = existing key scopes.** Mutating tools require API-key scopes from
   `keyScopes.ts` (new scope if needed); read tools carry `readOnlyHint`.
   Workspace isolation is enforced exactly as in REST — the adapter adds no
   second auth model.
5. **CRE observability.** Every tool call emits the same run/evidence events
   an equivalent REST call would, so MCP-driven actions land in the audit
   ledger indistinguishably.

## Tool-agnostic integration doctrine

Sponsor and vendor tooling plugs in at the edges as **optional adapters** —
nothing is load-bearing, everything is substitutable or self-buildable:

| Slot | Role | Current adapters | Substitution path |
| --- | --- | --- | --- |
| Discovery / registry | Get the server found and reachability-observed | Wellknown index, official MCP registry, self-hosted agent card | Any registry, or none — the server works unlisted; a registry entry is distribution, not a dependency |
| Execution substrate (for demo/sandboxed agent runs) | Ephemeral compute for agents under mandate | Local execution (always available), sandbox brokers (e.g. Sandcovery), cloud box runtimes (e.g. BoxLite) | Any single sandbox provider direct, or self-hosted microVMs — the broker layer itself exists to be substituted |
| Inference | Model calls inside governed runs | Multi-provider inference gateway (existing); Gemini/Gemma is one endpoint among many | Already substitutable per `SPONSORED_CREDITS.md` endpoint design |

Rules that keep this honest:

- **No sponsor SDK in the core path.** If a vendor disappears tomorrow the
  rail must still pass its test suite with the local/default adapters only.
- **Adapter interface first.** Where a sponsor capability is genuinely useful
  (sandboxed execution, registry announcement), define the narrowest internal
  interface that expresses it, implement the sponsor as one adapter, and keep
  a working default (local execution, self-published card) that needs no
  third party.
- **Prefer sponsors that are themselves substitutability layers.** A broker
  that routes across sandbox providers aligns with this doctrine by design;
  betting the rail on a single-vendor proprietary surface does not.

### Sponsor landscape at adoption time (Dec 2026, Agent Stack 48)

Point-in-time notes — re-verify before relying on any of these:

- **Wellknown** — machine-queryable index of agents, MCP servers and tools;
  separates declared vs observed data, probes reachability/reliability, anchors
  daily attestation roots. Integration surface: announce the server, claim
  ownership, read observed status. Zero runtime dependency by construction.
- **Sandcovery** — one API for ephemeral sandboxes across multiple providers
  (E2B, Daytona, Blaxel, Agent37…) with create/exec/TTL lifecycle, idempotent
  creates, routing by price/latency/uptime. Fits the execution-substrate slot.
- **BoxLite** — cloud boxes that run and expose agent-built apps at public
  HTTPS URLs. Same slot as Sandcovery; having both behind one interface is
  the cheapest possible proof that the interface is real.
- **Google (Gemini API / AI Studio / Gemma)** — inference sponsor. Slots into
  the existing multi-provider gateway as one more endpoint.

## Semantics worth knowing

A `spend_check` is a **pre-flight decision**, not capital consumption. Every
decision — approve, deny, hold — is receipted to the audit trail with a
content hash, but `statement_preview` reports *consumed* capital: allocations
actually settled through execution rails, attributed to runs. A mandate whose
agent only ever checked spend shows zero consumption in its statement, with
the full decision history still in the audit log. This separation is the
product: the gate and the ledger are different primitives.

## Tool surface — v1 scope

Same domain ops as the Capital UI, no more:

```text
mandate_list / mandate_get        # read
spend_check                       # policy evaluation of a proposed action (existing governance-check domain op, spec-reshaped)
outcome_sync                      # trigger the outcome connectors for a mandate
outcome_list                      # read ingested outcomes
statement_preview / statement_export
```

Out of scope for v1: spend execution (stays operator-gated), mandate creation
(keep the write surface small until key-scope hardening is reviewed), WebMCP
parity (separate surface, feature-detected).

## Connecting a host

**Remote (Streamable HTTP)** — the deployment exposes `POST /api/mcp`
(stateless; no session negotiation). Host config points at the URL with a
workspace API key carrying `governance:read` for read tools plus
`governance:write` for `spend_check` / `outcome_sync`:

```jsonc
{
  "mcpServers": {
    "cognivern": {
      "type": "http",
      "url": "https://api.cognivern.persidian.com/api/mcp",
      "headers": { "x-api-key": "cvn_…" }
    }
  }
}
```

**Local (stdio)** — for self-hosters and dev, the same server runs in-process
against the deployment's own database. Auth is the same workspace key — there
is no second auth path:

```jsonc
{
  "mcpServers": {
    "cognivern": {
      "command": "pnpm",
      "args": ["--dir", "/path/to/cognivern", "mcp:stdio"],
      "env": { "COGNIVERN_API_KEY": "cvn_…" }
    }
  }
}
```

## Verifying

- `tests/unit/McpServer.test.ts` — protocol-level contract tests through the
  SDK client over in-memory transport: tool surface, REST parity on
  `mandate_list`, workspace isolation, deterministic spend_check allow/deny,
  read-only key scope enforcement, honest empty/not-found states.
- Smoke-verified 2026-12-11 against a seeded local deployment: Streamable HTTP
  initialize/tools-list/tools-call via curl and via the SDK's
  `StreamableHTTPClientTransport` (deny over ceiling, approve within, audit
  receipt ids present); stdio transport verified with piped JSON-RPC.
- `npx @modelcontextprotocol/inspector` against both transports.
- Production-verified 2026-12-11 against the live deployment: workspace
  bootstrap (register → upgrade → agent/policy/mandate/API-key) driven entirely
  through the public product API, then `initialize` / `tools/list` /
  `tools/call` over Streamable HTTP — deterministic deny over the workspace
  ceiling (`Amount 400 exceeds threshold 250`), approve within it, audit
  receipt ids present in both outcomes.
