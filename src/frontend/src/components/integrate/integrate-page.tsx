"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Copy, Check, Terminal, Code2, Zap, ArrowRight, Shield, Key, Plus, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { HelpIcon } from "@/components/ui/help-icon";
import { PageHeader } from "@/components/ui/page-header";
import { DisclosureSection } from "@/components/ui/disclosure-section";
import { apiClient } from "@/lib/api-client";
import { useConfidentialRail } from "@/hooks/use-confidential-rail";
import {
  defaultExecutionRail,
  getRailById,
} from "@cognivern/shared";
import type { ApiKeyCreateResponse } from "@/lib/api-client";

const AVAILABLE_SCOPES = [
  { id: "agents:read", label: "Agents (read)" },
  { id: "agents:write", label: "Agents (write)" },
  { id: "governance:read", label: "Governance (read)" },
  { id: "governance:write", label: "Governance (write)" },
  { id: "audit:read", label: "Audit (read)" },
  { id: "spend:execute", label: "Spend (execute)" },
] as const;

function CodeBlock({ code, language }: { code: string; language: string }) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="relative group">
      <pre className="p-4 rounded-lg bg-zinc-950 text-zinc-100 text-sm overflow-x-auto font-mono leading-relaxed">
        <code>{code}</code>
      </pre>
      <button
        onClick={handleCopy}
        className="absolute top-2 right-2 p-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-400 opacity-0 group-hover:opacity-100 transition-opacity"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
      </button>
      <Badge
        variant="outline"
        className="absolute bottom-2 right-2 text-[10px] opacity-50"
      >
        {language}
      </Badge>
    </div>
  );
}

function StepCard({
  step,
  title,
  children,
}: {
  step: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-4">
      <div className="flex flex-col items-center">
        <div className="w-7 h-7 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center shrink-0">
          {step}
        </div>
        <div className="w-px flex-1 bg-border mt-2" />
      </div>
      <div className="pb-8 flex-1">
        <h3 className="font-semibold mb-2" style={{ fontFamily: "var(--font-space-grotesk)" }}>{title}</h3>
        {children}
      </div>
    </div>
  );
}

function ApiKeyGenerator() {
  const [newKeyName, setNewKeyName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>([
    "agents:read",
    "governance:read",
    "audit:read",
  ]);
  const [createdKey, setCreatedKey] = useState<ApiKeyCreateResponse | null>(null);
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<
    | { ok: true; agentCount: number }
    | { ok: false; message: string }
    | null
  >(null);

  const handleCreate = useCallback(async () => {
    if (!newKeyName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await apiClient.createWorkspaceApiKey({
        name: newKeyName.trim(),
        scopes: selectedScopes,
      });
      if (res.success && res.data) {
        setCreatedKey(res.data);
        setNewKeyName("");
      } else {
        setError(res.error || "Failed to create key");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create key");
    } finally {
      setCreating(false);
    }
  }, [newKeyName, selectedScopes]);

  const handleCopy = useCallback(() => {
    if (createdKey?.key) {
      navigator.clipboard.writeText(createdKey.key);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [createdKey]);

  const handleTestKey = useCallback(async () => {
    if (!createdKey?.key) return;
    setTesting(true);
    setTestResult(null);
    try {
      // Use ONLY the generated API key — no session JWT — to prove the key
      // itself works. This is the whole point of the verification step.
      // Always use a relative path so the request goes through the Next
      // rewrite proxy — NEXT_PUBLIC_API_URL points at the backend directly
      // and is blocked by the frontend's own CSP when called cross-origin.
      const response = await fetch(`/api/agents`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': createdKey.key,
        },
      });
      if (response.ok) {
        const body = await response.json();
        const count = (body.data || []).length;
        setTestResult({ ok: true, agentCount: count });
      } else {
        const errorBody = await response.text();
        setTestResult({
          ok: false,
          message: `Key test failed (${response.status}): ${errorBody.slice(0, 100)}`,
        });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "Request failed",
      });
    } finally {
      setTesting(false);
    }
  }, [createdKey]);

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Generate a key right here — no need to leave this page.
      </p>

      {!createdKey ? (
        <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3">
          <div className="flex gap-2">
            <div className="flex-1 relative">
              <Key className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Name your key (e.g. Trading Bot)"
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                className="pl-8"
              />
            </div>
            <Button
              size="sm"
              onClick={handleCreate}
              disabled={creating || !newKeyName.trim()}
              className="gap-1.5 shrink-0"
            >
              {creating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              {creating ? "Creating..." : "Generate Key"}
            </Button>
          </div>

          <div>
            <div className="text-xs text-muted-foreground mb-2">
              Scopes <span className="text-muted-foreground/60">(recommended defaults pre-selected)</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {AVAILABLE_SCOPES.map((scope) => (
                <button
                  key={scope.id}
                  onClick={() =>
                    setSelectedScopes((prev) =>
                      prev.includes(scope.id)
                        ? prev.filter((s) => s !== scope.id)
                        : [...prev, scope.id],
                    )
                  }
                  className={`text-[11px] px-2 py-1 rounded border transition-colors ${
                    selectedScopes.includes(scope.id)
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:border-primary/50"
                  }`}
                >
                  {scope.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="text-xs text-red-600 dark:text-red-400 p-2 rounded-lg bg-red-50 dark:bg-red-950/30">
              {error}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 text-emerald-500" />
            <span className="text-sm font-medium">Key created successfully</span>
          </div>
          <div className="text-xs text-muted-foreground">
            Copy this key now — it will only be shown once.
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 text-xs bg-background rounded px-3 py-2 border font-mono truncate select-all">
              {createdKey.key}
            </code>
            <Button
              size="sm"
              variant="outline"
              onClick={handleCopy}
              className="gap-1.5 shrink-0"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? "Copied!" : "Copy"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Use this key in the{" "}
            <code className="font-mono bg-background/50 px-1 rounded">x-api-key</code>{" "}
            header. Next step: try it with a governance check below.
          </p>

          {/* Test your key */}
          <div className="pt-2 border-t border-emerald-200 dark:border-emerald-800/50">
            <div className="flex items-center gap-2 mb-2">
              <Zap className="h-3.5 w-3.5 text-amber-500" />
              <span className="text-xs font-semibold">Test your key</span>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={handleTestKey}
              disabled={testing}
              className="h-7 gap-1.5 text-xs"
            >
              {testing ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Shield className="h-3 w-3" />
              )}
              {testing ? "Testing..." : "Verify key works"}
            </Button>
            {testResult?.ok && (
              <div className="mt-2 flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Key works — {testResult.agentCount} agent
                  {testResult.agentCount === 1 ? "" : "s"} visible.
                </span>
              </div>
            )}
            {testResult && !testResult.ok && (
              <div className="mt-2 flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
                <XCircle className="h-3.5 w-3.5 shrink-0" />
                <span>Key test failed: {testResult.message}</span>
              </div>
            )}
          </div>

          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setCreatedKey(null);
              setCopied(false);
              setTestResult(null);
            }}
            className="text-xs"
          >
            Generate another key
          </Button>
        </div>
      )}

      {/* Example key format */}
      <div className="text-xs text-muted-foreground/60 flex items-center gap-2">
        <div className="w-1 h-1 rounded-full bg-muted-foreground/30" />
        Keys start with <code className="font-mono text-[10px] px-1 py-0.5 rounded bg-muted">cvn_</code>
        and are scoped to this workspace — scopes are enforced on every call.
        In{" "}
        <a href="/settings" className="text-primary hover:underline">
          Settings
        </a>
        {" "}you can also seal a TEE spend mandate onto a key (enforced by the
        enclave, not the API) or wrap an existing credential you already own.
      </div>
    </div>
  );
}

export function IntegratePage() {
  // Display origin for curl/snippet examples. External callers hit the
  // backend directly (not the Vercel proxy), so snippets must point at the
  // canonical API origin. The dead api.cognivern.xyz hostname previously
  // lived here and broke every copied snippet.
  const baseUrl = "https://api.cognivern.persidian.com";
  const { view: rail } = useConfidentialRail();
  const searchParams = useSearchParams();
  // Pre-fill the agent ID in snippets when arriving from the agent workshop.
  const agentIdParam = searchParams.get("agentId") || "agent-YOUR-AGENT-ID";

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        eyebrow="Supporting"
        title="Integrate the Governance API"
        description="Connect one external system to Cognivern, generate a scoped key, and test its first governed request."
      />

      <div className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3">
        <Link href="/policies" className="bg-card p-4 transition-colors hover:bg-muted/40">
          <span className="text-xs font-semibold text-muted-foreground">1. Guardrails</span>
          <p className="mt-1 text-sm font-medium">Create an active policy</p>
        </Link>
        <Link href="/agents/workshop" className="bg-card p-4 transition-colors hover:bg-muted/40">
          <span className="text-xs font-semibold text-muted-foreground">2. Identity</span>
          <p className="mt-1 text-sm font-medium">Register the calling system</p>
        </Link>
        <a href="#quickstart" className="bg-card p-4 transition-colors hover:bg-muted/40">
          <span className="text-xs font-semibold text-muted-foreground">3. Key</span>
          <p className="mt-1 text-sm font-medium">Generate and test an API key</p>
        </a>
      </div>

      <DisclosureSection
        title="How Cognivern works"
        description="Optional overview of the request, decision, and audit flow"
        className="border-primary/20 bg-gradient-to-r from-primary/5 to-sky-500/5"
      >
        <div className="space-y-0 p-5">
          <div className="flex items-center gap-3 mb-3">
            <h2 className="font-semibold" style={{ fontFamily: "var(--font-space-grotesk)" }}>Governance decision flow</h2>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
            <Badge variant="secondary">System sends request</Badge>
            <ArrowRight className="h-3 w-3" />
            <Badge variant="secondary">Calls /governance/evaluate</Badge>
            <ArrowRight className="h-3 w-3" />
            <Badge variant="secondary">Policies checked</Badge>
            <ArrowRight className="h-3 w-3" />
            <Badge variant="outline">Approved / Held / Stopped</Badge>
            <ArrowRight className="h-3 w-3" />
            <Badge variant="secondary">Audit logged</Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-3">
            Your system calls Cognivern before every transaction. If the action
            violates a policy, it is stopped. Your system should respect the
            decision — or the audit trail will flag it.
          </p>
          <p className="text-xs text-muted-foreground mt-2">
            <strong>Works with any system</strong> that performs on-chain
            actions: trading bots, yield optimizers, rebalancers, payment
            agents, DAO treasury ops, bridge agents — anything that spends,
            swaps, stakes, or transfers.
          </p>
          <div className="mt-3 pt-3 border-t border-primary/10 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className="font-medium text-foreground">Every decision is recorded on-chain.</span>
            <span>GovernanceContract live on</span>
            <Badge variant="outline" className="text-[10px]">
              {getRailById("arbitrum-sepolia")?.displayName ?? "Arbitrum Sepolia"}
            </Badge>
            <Badge variant="outline" className="text-[10px]">
              {defaultExecutionRail().displayName}
            </Badge>
            <span>· {rail.integrateFragment} · private vendor selection when configured.</span>
          </div>
        </div>
      </DisclosureSection>

      <Tabs defaultValue="quickstart" className="space-y-4">
        <TabsList>
          <TabsTrigger value="quickstart">Quickstart</TabsTrigger>
          <TabsTrigger value="reference">API Reference</TabsTrigger>
          <TabsTrigger value="examples">Code Examples</TabsTrigger>
        </TabsList>

        {/* Quickstart */}
        <TabsContent id="quickstart" value="quickstart" className="space-y-2">
          <StepCard step={1} title="Get an API key">
            <ApiKeyGenerator />
          </StepCard>

          <StepCard step={2} title="Check governance before every spend">
            <p className="text-sm text-muted-foreground mb-3">
              Before your system executes a transaction, call the evaluate
              endpoint:
            </p>
            <CodeBlock
              language="bash"
              code={`curl -X POST ${baseUrl}/api/governance/evaluate \\
  -H "x-api-key: cvn_YOUR_KEY_HERE" \\
  -H "Content-Type: application/json" \\
  -d '{
    "agentId": "${agentIdParam}",
    "action": {
      "type": "swap",
      "description": "Swap 1500 USDC for ETH on Uniswap",
      "amount": 1500,
      "currency": "USDC"
    }
  }'`}
            />
          </StepCard>

          <StepCard step={3} title="Handle the response">
            <p className="text-sm text-muted-foreground mb-3">
              The API returns whether the action is allowed and why:
            </p>
            <CodeBlock
              language="json"
              code={`{
  "success": true,
  "data": {
    "allowed": true,
    "reasoning": "Action approved — passed 3 policy check(s)",
    "policyChecks": [
      { "policyId": "pol-abc123", "result": true, "reason": "Within daily limit" },
      { "policyId": "pol-def456", "result": true, "reason": "Uniswap is allowlisted" },
      { "policyId": "pol-ghi789", "result": true, "reason": "Chain restriction check passed" }
    ],
    "auditLogId": "log-agent-xxx-2026-05-23T10:00:00.000Z",
    "timestamp": "2026-05-23T10:00:00.000Z"
  }
}`}
            />
            <div className="mt-3 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-sm">
              <strong>If denied:</strong> the response has{" "}
              <code className="text-xs bg-background px-1 rounded">{`"allowed": false`}</code>{" "}
              with a{" "}
              <code className="text-xs bg-background px-1 rounded">
                reasoning
              </code>{" "}
              field explaining which policy blocked it. Your system should abort
              the transaction.
            </div>
          </StepCard>

          <StepCard step={4} title="That's it — your system is governed">
            <p className="text-sm text-muted-foreground">
              Every evaluation is automatically logged. View results in the{" "}
              <a
                href="/audit"
                className="text-primary underline underline-offset-2"
              >
                Audit Trail
              </a>
              . Adjust policies anytime from the{" "}
              <a
                href="/policies"
                className="text-primary underline underline-offset-2"
              >
                Policies
              </a>{" "}
              page.
            </p>
          </StepCard>
        </TabsContent>

        {/* API Reference */}
        <TabsContent value="reference" className="space-y-4">
    <div className="rounded-xl border bg-card p-5 space-y-4">
              <h3 className="font-semibold flex items-center gap-2" style={{ fontFamily: "var(--font-space-grotesk)" }}>
                <Terminal className="h-4 w-4" />
                Authentication
                <HelpIcon helpKey="security:apikeys" />
              </h3>
              <p className="text-sm text-muted-foreground">
                A machine-readable OpenAPI 3 spec is available at{" "}
                <a
                  href={`${baseUrl}/api/docs/openapi.json`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline underline-offset-2 hover:no-underline"
                >
                  /api/docs/openapi.json
                </a>{" "}
                for agent self-discovery.
              </p>
              <p className="text-sm text-muted-foreground">
                All requests require an{" "}
                <code className="text-xs bg-muted px-1.5 py-0.5 rounded">
                  x-api-key
                </code>{" "}
                header with a workspace-scoped API key (starts with{" "}
                <code className="text-xs bg-muted px-1.5 py-0.5 rounded">
                  cvn_
                </code>
                ).
              </p>
              <CodeBlock
                language="http"
                code={`x-api-key: cvn_YOUR_KEY_HERE`}
              />
            </div>

    <div className="rounded-xl border bg-card p-5 space-y-3">
              <h3 className="font-semibold flex items-center gap-2" style={{ fontFamily: "var(--font-space-grotesk)" }}>
                <Shield className="h-4 w-4 text-emerald-500" />
                Security Features
              </h3>
              <ul className="text-sm text-muted-foreground space-y-2">
                <li className="flex items-start gap-2">
                  <Check className="h-3.5 w-3.5 mt-0.5 text-emerald-500 shrink-0" />
                  API keys hashed with scrypt — only the prefix is visible after creation
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-3.5 w-3.5 mt-0.5 text-emerald-500 shrink-0" />
                  Rate limiting: 50 req/min per key, 100/min per workspace, persistent across restarts
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-3.5 w-3.5 mt-0.5 text-emerald-500 shrink-0" />
                  Nonce-based SIWE authentication prevents replay attacks
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-3.5 w-3.5 mt-0.5 text-emerald-500 shrink-0" />
                  <code className="text-xs bg-muted px-1 py-0.5 rounded">Idempotency-Key</code>{" "}
                  header prevents duplicate spend execution (24h TTL)
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-3.5 w-3.5 mt-0.5 text-emerald-500 shrink-0" />
                  Contract addresses automatically audited via ChainGPT before spend
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-3.5 w-3.5 mt-0.5 text-emerald-500 shrink-0" />
                  Body limits: 512KB (data plane), 10MB (control plane) — Helmet CSP enabled
                </li>
              </ul>
            </div>

          <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/30 p-4 space-y-2">
            <h4 className="text-sm font-semibold text-blue-900 dark:text-blue-100">
              Which governance endpoint should I use?
            </h4>
            <ul className="text-xs text-blue-800 dark:text-blue-200 space-y-1.5">
              <li>
                <code className="bg-blue-100 dark:bg-blue-900 px-1 rounded">/api/governance/evaluate</code>{" "}
                — Policy check only. Use this to test whether an action would
                pass your rules. No on-chain execution, no contract audit.
                Returns <code>allowed</code>, <code>decision</code>,{" "}
                <code>policyChecks</code>.
              </li>
              <li>
                <code className="bg-blue-100 dark:bg-blue-900 px-1 rounded">/api/spend/preview</code>{" "}
                — Dry-run a real spend. Runs policy check + ChainGPT contract
                audit + tx simulation. No money moves. Use this before
                executing.
              </li>
              <li>
                <code className="bg-blue-100 dark:bg-blue-900 px-1 rounded">/api/spend</code>{" "}
                — Execute a real on-chain spend. Requires a successful preview
                and (for the Copilot agent) human confirmation.
              </li>
              <li>
                <code className="bg-blue-100 dark:bg-blue-900 px-1 rounded">/api/mcp/governance-check</code>{" "}
                — MCP-compliant tool endpoint for AI agents. Same evaluation
                as /api/governance/evaluate but returns an MCP tool result
                envelope.
              </li>
              <li>
                <code className="bg-blue-100 dark:bg-blue-900 px-1 rounded">/api/mcp/telegraph-verification</code>{" "}
                — Discovery manifest for deterministic Telegraph verification
                tools. POST to <code>/api/mcp/telegraph-verification/&lt;tool&gt;</code>{" "}
                for local model-outcome comparison, cost-per-verified-answer,
                evidence hashing, or a non-executing payment-screening plan.
                These tools never purchase intelligence or settle payment.
              </li>
              <li>
                <code className="bg-blue-100 dark:bg-blue-900 px-1 rounded">/api/mcp/telegraph-verification/monad-x402/evidence</code>{" "}
                — x402-paid Monad testnet endpoint returning a deterministic
                supplier-payment assurance artifact from caller-supplied
                evidence. It evaluates completeness and policy outcome after
                payment verification; it does not execute the supplier payment
                or authenticate miner signatures.
              </li>
            </ul>
          </div>

          <EndpointCard
            method="POST"
            path="/api/governance/evaluate"
            description="Evaluate a system action against workspace policies"
            requestBody={`{
  "agentId": "string (required) — ID of the registered API identity",
  "action": {
    "type": "string (required) — e.g. swap, transfer, stake",
    "description": "string — human-readable description",
    "amount": "number — transaction amount",
    "currency": "string — e.g. USDC, ETH"
  },
  "policyId": "string (optional) — evaluate against a specific policy"
}`}
            responseBody={`{
  "success": true,
  "data": {
    "allowed": boolean,
    "decision": "approved" | "denied" | "held",
    "reasoning": "string — why allowed, denied, or held",
    "policyChecks": [
      { "policyId": "string", "result": boolean, "reason": "string" }
    ],
    "auditLogId": "string",
    "timestamp": "ISO 8601"
  }
}`}
          />

          <EndpointCard
            method="POST"
            path="/api/agents/register"
            description="Register a new API identity in your workspace"
            requestBody={`{
  "name": "string (required)",
  "role": "string (required) — e.g. DeFi Trading",
  "chain": "string (required) — e.g. Ethereum, Arbitrum",
  "walletAddress": "string (optional)",
  "budget": "string (optional) — e.g. $5,000"
}`}
            responseBody={`{
  "success": true,
  "data": {
    "id": "agent-xxxxxxxx",
    "name": "string",
    "role": "string",
    "status": "active",
    "chain": "string",
    "budget": "string",
    "trades": 0,
    "spendHistory": []
  }
}`}
          />

          <EndpointCard
            method="GET"
            path="/api/agents"
            description="List all agents in your workspace"
            responseBody={`{
  "success": true,
  "data": [
    { "id": "...", "name": "...", "role": "...", "status": "active", ... }
  ]
}`}
          />

          <EndpointCard
            method="GET"
            path="/api/governance/policies"
            description="List all active policies in your workspace"
            responseBody={`{
  "success": true,
  "data": [
    { "id": "...", "name": "...", "type": "budget", "status": "active", "rules": [...] }
  ]
}`}
          />

          <EndpointCard
            method="GET"
            path="/api/audit/logs"
            description="Get audit trail for your workspace"
            responseBody={`{
  "success": true,
  "data": {
    "logs": [...],
    "summary": { "totalActions": 5, "complianceRate": 80, ... }
  }
}`}
          />
        </TabsContent>

        {/* Code Examples */}
        <TabsContent value="examples" className="space-y-4">
    <div className="rounded-xl border bg-card p-5 space-y-4">
              <h3 className="font-semibold flex items-center gap-2" style={{ fontFamily: "var(--font-space-grotesk)" }}>
                <Code2 className="h-4 w-4" />
                TypeScript / Node.js
              </h3>
              <CodeBlock
                language="typescript"
                code={`const COGNIVERN_API_KEY = process.env.COGNIVERN_API_KEY; // cvn_...
const COGNIVERN_URL = "${baseUrl}";
const AGENT_ID = "${agentIdParam}";

async function checkGovernance(action: {
  type: string;
  description: string;
  amount: number;
  currency: string;
}): Promise<boolean> {
  const res = await fetch(\`\${COGNIVERN_URL}/api/governance/evaluate\`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": COGNIVERN_API_KEY,
    },
    body: JSON.stringify({ agentId: AGENT_ID, action }),
  });

  const { data } = await res.json();

  if (!data.allowed) {
    console.log("Governance DENIED:", data.reasoning);
    return false;
  }

  console.log("Governance APPROVED:", data.reasoning);
  return true;
}

// Usage in your system's main loop:
async function executeSwap(amount: number) {
  const allowed = await checkGovernance({
    type: "swap",
    description: \`Swap \${amount} USDC for ETH\`,
    amount,
    currency: "USDC",
  });

  if (!allowed) return; // Abort — policy violation

  // ... execute the actual swap
}`}
              />
            </div>

          <div className="rounded-xl border bg-card p-5 space-y-4">
              <h3 className="font-semibold flex items-center gap-2" style={{ fontFamily: "var(--font-space-grotesk)" }}>
                <Code2 className="h-4 w-4" />
                Python
              </h3>
              <CodeBlock
                language="python"
                code={`import requests
import os

COGNIVERN_URL = "${baseUrl}"
API_KEY = os.environ["COGNIVERN_API_KEY"]  # cvn_...
AGENT_ID = "${agentIdParam}"

def check_governance(action_type: str, description: str, amount: float, currency: str = "USDC") -> bool:
    """Check if an action is allowed by workspace policies."""
    res = requests.post(
        f"{COGNIVERN_URL}/api/governance/evaluate",
        headers={"x-api-key": API_KEY, "Content-Type": "application/json"},
        json={
            "agentId": AGENT_ID,
            "action": {
                "type": action_type,
                "description": description,
                "amount": amount,
                "currency": currency,
            },
        },
    )
    data = res.json()["data"]

    if not data["allowed"]:
        print(f"DENIED: {data['reasoning']}")
        return False

    print(f"APPROVED: {data['reasoning']}")
    return True

# Usage:
if check_governance("swap", "Swap 2000 USDC for ETH", 2000):
    # execute the swap
    pass`}
              />
            </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function EndpointCard({
  method,
  path,
  description,
  requestBody,
  responseBody,
}: {
  method: string;
  path: string;
  description: string;
  requestBody?: string;
  responseBody: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-5 space-y-3">
        <div className="flex items-center gap-3">
          <Badge
            variant={method === "GET" ? "secondary" : "default"}
            className="font-mono text-xs"
          >
            {method}
          </Badge>
          <code className="text-sm font-mono">{path}</code>
        </div>
        <p className="text-sm text-muted-foreground">{description}</p>
        {requestBody && (
          <div>
            <div className="text-xs font-medium text-muted-foreground mb-1">
              Request body
            </div>
            <CodeBlock language="json" code={requestBody} />
          </div>
        )}
        <div>
          <div className="text-xs font-medium text-muted-foreground mb-1">
            Response
          </div>
          <CodeBlock language="json" code={responseBody} />
        </div>
      </div>
  );
}
