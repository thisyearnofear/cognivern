"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
import { motion, useReducedMotion } from "motion/react";
import { MOTION_DURATION, MOTION_EASE } from "@/lib/motion-tokens";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PageState } from "@/components/ui/error-state";
import { PageHeader } from "@/components/ui/page-header";
import { DisclosureSection } from "@/components/ui/disclosure-section";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ShieldCheck,
  PlusCircle,
  X,
  Lock,
  Scale,
  ClipboardList,
  UserCheck,
  EyeOff,
  Zap,
  Loader2,
  History,
  Plus,
  Trash2,
  Share2,
  Check,
  AlertTriangle,
  Pause,
  Play,
  PlayCircle,
} from "lucide-react";
import { PolicyVersionHistory } from "./policy-version-history";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePolicies, useAuditLogs } from "@/hooks/use-api";
import { useConfidentialRail } from "@/hooks/use-confidential-rail";
import { apiClient } from "@/lib/api-client";
import { mutate } from "swr";
import { HelpIcon } from "@/components/ui/help-icon";
import { authFetch } from "@/lib/auth-fetch";
import { useAuthStore } from "@/stores/auth-store";
import { formatWeiAsEth } from "@/lib/budget-format";
import { BoundaryBar } from "@/components/primitives/boundary-bar";
import { EmptyPolicyPlate } from "@/components/illustrations/empty-policy-plate";

const POLICY_TEMPLATES = [
  {
    id: "strict-budget",
    name: "Strict Budget",
    desc: "Max $100/day, deny above $500 per tx",
    icon: Lock,
    type: "budget",
    previewBoundary: { approveLimit: 100, hardLimit: 500 },
    rules: [
      { condition: "amount > 500", action: "deny" },
      { condition: "daily_total > 100", action: "deny" },
    ],
  },
  {
    id: "moderate-budget",
    name: "Moderate Budget",
    desc: "Max $500/day, flag above $1,000",
    icon: Scale,
    type: "budget",
    previewBoundary: { approveLimit: 500, hardLimit: 1000 },
    rules: [
      { condition: "amount > 1000", action: "deny" },
      { condition: "daily_total > 500", action: "flag" },
    ],
  },
  {
    id: "dex-only",
    name: "DEX Allowlist",
    desc: "Only Uniswap, Curve, Sushi allowed",
    icon: ClipboardList,
    type: "allowlist",
    rules: [
      {
        condition: "vendor NOT IN [uniswap, curve, sushiswap]",
        action: "deny",
      },
    ],
  },
  {
    id: "human-approval",
    name: "Human Approval",
    desc: "Require approval above $500",
    icon: UserCheck,
    type: "approval",
    rules: [{ condition: "amount > 500", action: "flag" }],
  },
];

/** Extract real per-transaction amount boundaries from policy rules.
 *  Returns null when a policy is not amount-bounded; vendor/chain rules do
 *  not map onto a spend-threshold instrument without inventing limits. */
function extractAmountBoundary(
  rules: Array<{ condition: string; action: string }>,
): { approveLimit: number; hardLimit: number } | null {
  const amountFor = (action: string) => {
    const values = rules
      .filter((rule) => rule.action === action)
      .map((rule) => rule.condition.match(/^amount\s*>\s*(\d+(?:\.\d+)?)$/)?.[1])
      .filter((value): value is string => Boolean(value))
      .map(Number)
      .filter((value) => Number.isFinite(value) && value > 0);
    return values.length ? Math.min(...values) : null;
  };
  const hardLimit = amountFor("deny");
  const approveLimit = amountFor("flag");
  if (!hardLimit || !approveLimit || approveLimit >= hardLimit) return null;
  return { approveLimit, hardLimit };
}

export function PoliciesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: rawPolicies, isLoading, error } = usePolicies();
  const { data: auditLogs } = useAuditLogs();
  const { view: rail } = useConfidentialRail();
  const isConnected = useAuthStore((s) => s.isConnected);
  const reduceMotion = useReducedMotion();
  const [showCreate, setShowCreate] = useState(false);
  const [quickCreating, setQuickCreating] = useState<string | null>(null);
  const [historyPolicy, setHistoryPolicy] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [copiedPolicyId, setCopiedPolicyId] = useState<string | null>(null);
  const [importedTemplate, setImportedTemplate] = useState<null | {
    name: string;
    type: string;
    description: string;
    rules: { condition: string; action: string }[];
  }>(null);
  const [holds, setHolds] = useState<Array<{
    policyId: string;
    policyName: string;
    reason: string;
    heldAt: string;
    triggeredBy: {
      id: string;
      type: string;
      title: string;
      severity: string;
      affectedProtocols: string[];
      affectedTokens: string[];
      timestamp: string;
    };
  }>>([]);
  const [releasingHold, setReleasingHold] = useState<string | null>(null);

  useEffect(() => {
    if (!isConnected) return;
    let cancelled = false;
    const fetchHolds = async () => {
      try {
        const res = await authFetch("/api/webhooks/holds");
        const json = await res.json();
        if (!cancelled && json.success) {
          setHolds(json.data.holds || []);
        }
      } catch {
        // ignore
      }
    };
    fetchHolds();
    const interval = setInterval(fetchHolds, 15000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [isConnected]);

  const handleReleaseHold = useCallback(
    async (policyId: string, policyName: string) => {
      setReleasingHold(policyId);
      try {
        const res = await authFetch(
          `/api/webhooks/holds/${policyId}/release`,
          { method: "POST" },
        );
        const json = await res.json();
        if (json.success) {
          setHolds((prev) => prev.filter((h) => h.policyId !== policyId));
          mutate("/api/governance/policies");
          // Same close-the-loop pattern as policy create. Confirm the
          // release + nudge toward the next action (re-run the affected
          // governance checks).
          toast.success(`Released: ${policyName}`, {
            description:
              "Policy is active again. Re-run any held evaluations to confirm they pass.",
            action: {
              label: "Run a check",
              onClick: () => router.push("/governance/check"),
            },
          });
        } else {
          toast.error(`Failed to release ${policyName}`, {
            description: json.error || "Unknown error — try again.",
          });
        }
      } catch (err) {
        toast.error(`Failed to release ${policyName}`, {
          description:
            err instanceof Error ? err.message : "Network error — try again.",
        });
      } finally {
        setReleasingHold(null);
      }
    },
    [router],
  );

  // Import shared policy from URL query param
  const templateParam = searchParams.get("template");
  const parsedTemplate = (() => {
    if (!templateParam) return null;
    try {
      const decoded = JSON.parse(atob(templateParam));
      if (decoded?.name && decoded?.type) return decoded;
    } catch {
      // Malformed template — ignore silently
    }
    return null;
  })();

  // Sync parsed template to state once on mount
  if (parsedTemplate && !importedTemplate) {
    setImportedTemplate(parsedTemplate);
    setShowCreate(true);
  }

  const policies = Array.isArray(rawPolicies)
    ? rawPolicies.map((p) => ({
        id: p.id,
        name: p.name,
        type: p.type,
        agents: p.agents,
        violations: p.violations,
        status: p.status,
        desc: p.description,
        confidential: p.metadata?.confidential === true,
        rules: p.rules || [],
        approvalThreshold: p.approvalThreshold,
      }))
    : [];

  const triggerCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (Array.isArray(auditLogs)) {
      for (const log of auditLogs) {
        for (const check of log.policyChecks || []) {
          counts[check.policyId] = (counts[check.policyId] || 0) + 1;
        }
      }
    }
    return counts;
  }, [auditLogs]);

  const handleQuickCreate = useCallback(
    async (template: (typeof POLICY_TEMPLATES)[number]) => {
      setQuickCreating(template.id);
      try {
        await apiClient.createGovernancePolicy({
          name: template.name,
          type: template.type,
          description: template.desc,
          rules: template.rules,
        });
        mutate("/api/governance/policies");
        // Close the loop: silent success was the audit's #1 dead end. Toast
        // the win + offer a one-click handoff into Governance Check so the
        // user can immediately see the policy in action.
        toast.success(`Policy created: ${template.name}`, {
          description: template.desc,
          action: {
            label: "Test it",
            onClick: () => router.push("/governance/check"),
          },
        });
      } catch (err) {
        toast.error("Failed to create policy", {
          description:
            err instanceof Error ? err.message : "Unknown error — try again.",
        });
      } finally {
        setQuickCreating(null);
      }
    },
    [router],
  );

  const handleSharePolicy = useCallback((policy: (typeof policies)[number]) => {
    const shareable = {
      name: policy.name,
      type: policy.type,
      description: policy.desc,
      rules: policy.rules || [],
    };
    const encoded = btoa(JSON.stringify(shareable));
    const url = `${window.location.origin}/policies?template=${encoded}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedPolicyId(policy.id);
      setTimeout(() => setCopiedPolicyId(null), 2000);
    });
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Funded mandate"
        title="Policies"
        description="Set boundaries for what runs automatically and what holds."
        action={
          <>
            {error && <Badge variant="destructive" className="text-xs">Error</Badge>}
            {rail.rail === "flare" && (
              <Button
                variant="outline"
                onClick={() => router.push("/governance/check?confidential=1")}
                className="border-amber-300 text-amber-800 dark:border-amber-700 dark:text-amber-200"
              >
                <Lock className="h-4 w-4" /> Try confidential spend
              </Button>
            )}
            <Button onClick={() => setShowCreate(true)}>
              <PlusCircle className="h-4 w-4" /> Create policy
            </Button>
          </>
        }
      />

      {/* Held Policies Banner */}
      {holds.length > 0 && (
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.out }}
          className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/80 dark:bg-amber-950/30 overflow-hidden"
        >
          <div className="flex items-center gap-2 px-4 py-3 border-b border-amber-200 dark:border-amber-800">
            <AlertTriangle className="h-4 w-4 text-amber-800 dark:text-amber-300" />
            <span className="font-semibold text-sm text-amber-800 dark:text-amber-200">
              {holds.length} {holds.length === 1 ? "Policy" : "Policies"} Auto-Held
            </span>
            <Badge variant="outline" className="text-[10px] border-amber-300 text-amber-800 dark:border-amber-700 dark:text-amber-300 ml-auto">
              News-triggered
            </Badge>
          </div>
          <div className="divide-y divide-amber-200 dark:divide-amber-800/50">
            {holds.map((hold) => (
              <div key={hold.policyId} className="px-4 py-3 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <Pause className="h-3.5 w-3.5 text-amber-800 dark:text-amber-300 flex-shrink-0" />
                    <span className="font-medium text-sm text-foreground">{hold.policyName}</span>
                    <Badge
                      variant={
                        hold.triggeredBy.severity === "critical"
                          ? "destructive"
                          : hold.triggeredBy.severity === "high"
                            ? "secondary"
                            : "outline"
                      }
                      className="text-[10px] capitalize"
                    >
                      {hold.triggeredBy.severity}
                    </Badge>
                  </div>
                  <div className="text-xs text-muted-foreground mb-1">
                    <span className="font-medium text-amber-700 dark:text-amber-300 capitalize">{hold.triggeredBy.type}:</span>{" "}
                    {hold.triggeredBy.title}
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground/70">
                    {hold.triggeredBy.affectedProtocols.length > 0 && (
                      <span>Protocols: {hold.triggeredBy.affectedProtocols.join(", ")}</span>
                    )}
                    {hold.triggeredBy.affectedTokens.length > 0 && (
                      <span>Tokens: {hold.triggeredBy.affectedTokens.join(", ")}</span>
                    )}
                    <span>Held: {new Date(hold.heldAt).toLocaleString()}</span>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleReleaseHold(hold.policyId, hold.policyName)}
                  disabled={releasingHold === hold.policyId}
                  className="shrink-0 h-8 text-xs gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-300 dark:hover:bg-emerald-950/30"
                >
                  {releasingHold === hold.policyId ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Play className="h-3 w-3" />
                  )}
                  Release
                </Button>
              </div>
            ))}
          </div>
        </motion.div>
      )}

      {/* Quick-create templates */}
      {policies.length === 0 && !isLoading && !error && (
        <DisclosureSection
          title="Start with a policy"
          description="Choose a boundary that fits the first system you want to govern."
          defaultOpen
          className="border-primary/20 bg-primary/[.02]"
        >
          <div className="space-y-3 p-4">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-500" />
              <span className="text-sm font-medium">Quick start templates</span>
            </div>
            <EmptyPolicyPlate className="mx-auto max-w-[280px]" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {POLICY_TEMPLATES.map((t, i) => (
              <motion.div
                key={t.id}
                initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.out, delay: i * 0.05 }}
              >
              <button
                key={t.id}
                onClick={() => handleQuickCreate(t)}
                disabled={quickCreating !== null}
                className="p-4 rounded-xl border border-border text-left hover:border-primary/50 hover:bg-muted/50 transition-colors disabled:opacity-50"
              >
                <div className="flex items-center gap-2 mb-2">
                  <t.icon className="h-4 w-4 text-primary" aria-hidden />
                  <span className="text-sm font-medium">{t.name}</span>
                </div>
                <p className="text-xs text-muted-foreground mb-3">{t.desc}</p>
                {t.previewBoundary && (
                  <BoundaryBar
                    compact
                    className="mb-3"
                    approveLimit={t.previewBoundary.approveLimit}
                    hardLimit={t.previewBoundary.hardLimit}
                    maxDisplay={t.previewBoundary.hardLimit * 1.5}
                    value={t.previewBoundary.approveLimit}
                  />
                )}
                {quickCreating === t.id ? (
                  <div className="flex items-center gap-1.5 text-xs text-primary">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Creating...
                  </div>
                ) : (
                  <span className="text-xs text-primary">Click to create</span>
                )}
              </button>
              </motion.div>
            ))}
          </div>
          </div>
        </DisclosureSection>
      )}

      {showCreate && (
        <CreatePolicyForm
          onClose={() => {
            setShowCreate(false);
            setImportedTemplate(null);
          }}
          initialTemplate={importedTemplate ?? undefined}
        />
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-border rounded-xl overflow-hidden">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-card p-5">
              <Skeleton className="h-32 w-full" />
            </div>
          ))}
        </div>
      ) : error ? (
        <PageState variant="error" title="Could not load policies" message="Your governance guardrails are unavailable right now." action={{ label: "Retry", onClick: () => router.refresh() }} />
      ) : policies.length === 0 ? null : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-border rounded-xl overflow-hidden">
          {policies.map((policy, i) => (
            <motion.div
              key={policy.id}
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.out, delay: i * 0.04 }}
              className={`bg-card p-5 transition-colors ${
                policy.confidential
                  ? "border-l-2 border-amber-400/50"
                  : ""
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`p-2 rounded-lg ${
                      policy.confidential
                        ? "bg-amber-100 dark:bg-amber-950"
                        : policy.status === "active"
                          ? "bg-emerald-100 dark:bg-emerald-950"
                          : "bg-stone-100 dark:bg-stone-800"
                    }`}
                  >
                    {policy.confidential ? (
                      <Lock className="h-5 w-5 text-amber-800 dark:text-amber-300" />
                    ) : (
                      <ShieldCheck
                        className={`h-5 w-5 ${policy.status === "active" ? "text-emerald-700 dark:text-emerald-400" : "text-stone-400"}`}
                      />
                    )}
                  </div>
                  <div>
                    <div className="font-semibold" style={{ fontFamily: "var(--font-space-grotesk)" }}>{policy.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {policy.type}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {policy.confidential && (
                    <Badge
                      variant="outline"
                      className="text-[10px] border-amber-300 text-amber-800 dark:border-amber-700 dark:text-amber-300"
                    >
                      {rail.badge}
                    </Badge>
                  )}
                  <Badge
                    variant={
                      policy.status === "active" ? "secondary" : "outline"
                    }
                  >
                    {policy.status}
                  </Badge>
                </div>
              </div>
              <p className="text-sm text-muted-foreground mb-4">
                {policy.desc}
              </p>
              {(() => {
                const boundary = extractAmountBoundary(policy.rules);
                if (!boundary) return null;
                return (
                  <BoundaryBar
                    compact
                    className="mb-4"
                    approveLimit={boundary.approveLimit}
                    hardLimit={boundary.hardLimit}
                    maxDisplay={boundary.hardLimit * 1.5}
                    value={boundary.approveLimit}
                    confidential={policy.confidential}
                  />
                );
              })()}
              {policy.confidential && (
                <div className="flex items-center gap-2 mb-3 px-2 py-1.5 rounded-md bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-700 dark:text-amber-300">
                  <EyeOff className="h-3 w-3" />
                  <span>{rail.policyHint}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-6 text-sm">
                  <div>
                    <span className="text-muted-foreground text-xs">
                      Identities:
                    </span>{" "}
                    <span className="font-medium">{policy.agents}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground text-xs">
                      Violations:
                    </span>{" "}
                    <span
                      className={`font-medium ${policy.violations > 0 ? "text-amber-500" : ""}`}
                    >
                      {policy.violations}
                    </span>
                  </div>
                  {(triggerCounts[policy.id] ?? 0) > 0 && (
                    <div>
                      <span className="text-muted-foreground text-xs">
                        Triggered:
                      </span>{" "}
                      <span className="font-medium">
                        {triggerCounts[policy.id]}
                      </span>
                    </div>
                  )}
                  {policy.approvalThreshold && (
                    <div title={`Spends at/above this amount are held for operator approval before signing (raw: ${policy.approvalThreshold} wei)`}>
                      <span className="text-muted-foreground text-xs">
                        Approval ≥:
                      </span>{" "}
                      <span className="font-medium tabular-nums">
                        {formatWeiAsEth(policy.approvalThreshold)}
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => router.push("/governance/check")}
                    className="h-7 gap-1 text-xs"
                    title="Test a spend against this policy"
                  >
                    <PlayCircle className="h-3 w-3" />
                    Test
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleSharePolicy(policy)}
                    className="h-7 gap-1 text-xs"
                    title="Copy shareable link"
                  >
                    {copiedPolicyId === policy.id ? (
                      <>
                        <Check className="h-3 w-3 text-green-500" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Share2 className="h-3 w-3" />
                        Share
                      </>
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setHistoryPolicy({ id: policy.id, name: policy.name })
                    }
                    className="h-7 gap-1 text-xs"
                  >
                    <History className="h-3 w-3" />
                    History
                  </Button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {historyPolicy && (
        <PolicyVersionHistory
          policyId={historyPolicy.id}
          policyName={historyPolicy.name}
          open={!!historyPolicy}
          onClose={() => setHistoryPolicy(null)}
        />
      )}
    </div>
  );
}

const POLICY_TYPES = [
  { id: "budget", label: "Budget / Spend Limit", helpKey: "policy:budget" },
  { id: "allowlist", label: "Vendor Allowlist", helpKey: "policy:allowlist" },
  { id: "chain", label: "Chain Restriction", helpKey: "policy:chain" },
  { id: "approval", label: "Human Approval", helpKey: "policy:approval" },
];

const RULE_PRESETS = [
  { label: "Amount > $500", condition: "amount > 500" },
  { label: "Amount > $1000", condition: "amount > 1000" },
  { label: "Daily total > $2000", condition: "daily_total > 2000" },
  { label: "Not in allowlist", condition: "vendor NOT IN allowlist" },
  { label: "Unknown chain", condition: "chain NOT IN [ethereum, arbitrum, base]" },
];

interface PolicyRule {
  condition: string;
  action: string;
}

interface VisualRule {
  field: string;
  operator: string;
  value: string;
  action: string;
}

const RULE_FIELDS = [
  { id: "amount", label: "Amount", type: "number" },
  { id: "daily_total", label: "Daily Total", type: "number" },
  { id: "vendor", label: "Vendor", type: "text" },
  { id: "chain", label: "Chain", type: "text" },
];

const RULE_OPERATORS = [
  { id: ">", label: "greater than" },
  { id: "<", label: "less than" },
  { id: "===", label: "equals" },
  { id: "NOT IN", label: "not in" },
  { id: "IN", label: "in" },
];

const RULE_ACTIONS = [
  { id: "deny", label: "Deny" },
  { id: "flag", label: "Flag for review" },
  { id: "allow", label: "Allow" },
];

function conditionFromVisual(rule: VisualRule): string {
  if (!rule.field || !rule.operator || !rule.value) return "";
  if (rule.operator === "NOT IN" || rule.operator === "IN") {
    return `${rule.field} ${rule.operator} [${rule.value}]`;
  }
  return `${rule.field} ${rule.operator} ${rule.value}`;
}

function visualFromCondition(condition: string): VisualRule {
  const match = condition.match(/^(\w+)\s*(>|<|===|NOT IN|IN)\s*(.*)$/);
  if (!match) return { field: "", operator: ">", value: "", action: "deny" };
  const [, field, operator, value] = match;
  let cleanValue = value;
  if (operator === "NOT IN" || operator === "IN") {
    cleanValue = value.replace(/^\[|\]$/g, "");
  }
  return { field, operator, value: cleanValue, action: "deny" };
}

/** Plain-English render for a single rule. Keep in sync with RULE_FIELDS,
 *  RULE_OPERATORS, RULE_ACTIONS — so users can verify what they built
 *  without parsing the DSL. */
function humanizeRule(rule: PolicyRule): string | null {
  const cond = rule.condition.trim();
  if (!cond) return null;
  const m = cond.match(/^(\w+)\s*(>|<|===|NOT IN|IN)\s*(.+)$/);
  const verb =
    rule.action === "deny"
      ? "block"
      : rule.action === "flag"
        ? "flag for review"
        : "allow";
  if (!m) return `${verb} when ${cond}`;
  const [, field, op, rawValue] = m;
  const fieldLabel =
    RULE_FIELDS.find((f) => f.id === field)?.label.toLowerCase() ?? field;
  const opPhrase =
    op === ">"
      ? "exceeds"
      : op === "<"
        ? "is under"
        : op === "==="
          ? "equals"
          : op === "IN"
            ? "is in"
            : "is not in";
  const isNumeric = /^(amount|daily_total)$/.test(field);
  const value = rawValue.trim().replace(/^\[|\]$/g, "");
  const formattedValue = isNumeric ? `$${value}` : value;
  return `${verb} transactions where ${fieldLabel} ${opPhrase} ${formattedValue}`;
}

function CreatePolicyForm({
  onClose,
  initialTemplate,
}: {
  onClose: () => void;
  initialTemplate?: {
    name: string;
    type: string;
    description: string;
    rules: { condition: string; action: string }[];
  };
}) {
  const { view: rail } = useConfidentialRail();
  const [name, setName] = useState(initialTemplate?.name ?? "");
  const [type, setType] = useState(initialTemplate?.type ?? "budget");
  const [description, setDescription] = useState(initialTemplate?.description ?? "");
  const [encrypted, setEncrypted] = useState(false);
  const [rules, setRules] = useState<PolicyRule[]>(
    initialTemplate?.rules?.length
      ? initialTemplate.rules
      : [{ condition: "", action: "deny" }],
  );
  const [appliedTemplate, setAppliedTemplate] = useState<string | null>(null);
  const [visualMode, setVisualMode] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Spend amount (wei) at/above which spend is held for operator approval
  // before signing. Blank = no threshold gating (existing behaviour).
  const [approvalThreshold, setApprovalThreshold] = useState<string>("");

  /** Apply a template chip: pre-fill name/type/description/rules and (for
   *  the FHE confidential template) toggle encryption on. User can still
   *  edit any field afterwards. */
  const applyTemplate = useCallback(
    (t: (typeof POLICY_TEMPLATES)[number]) => {
      setName(t.name);
      setType(t.type);
      setDescription(t.desc);
      setRules(
        t.rules.length
          ? t.rules.map((r) => ({ condition: r.condition, action: r.action }))
          : [{ condition: "", action: "deny" }],
      );
      setAppliedTemplate(t.id);
      setError(null);
    },
    [],
  );

  const addRule = () => setRules((r) => [...r, { condition: "", action: "deny" }]);
  const removeRule = (idx: number) =>
    setRules((r) => r.filter((_, i) => i !== idx));
  const updateRule = (idx: number, field: keyof PolicyRule, value: string) =>
    setRules((r) => r.map((rule, i) => (i === idx ? { ...rule, [field]: value } : rule)));

  const updateVisualRule = (idx: number, visual: Partial<VisualRule>) => {
    const current = visualFromCondition(rules[idx].condition);
    const next = { ...current, ...visual };
    updateRule(idx, "condition", conditionFromVisual(next));
  };

  const handleCreate = useCallback(async () => {
    if (!name.trim() || !type) return;
    setCreating(true);
    setError(null);

    try {
      const policyRules = encrypted
        ? [
            {
              id: "fhe-budget-check",
              type: "deny",
              condition: "true",
              action: {
                type: "block",
                parameters: { reason: "Confidential evaluation required" },
              },
              metadata: { confidential: true },
            },
          ]
        : rules
            .filter((r) => r.condition.trim())
            .map((r) => ({ condition: r.condition.trim(), action: r.action }));

      const metadata = encrypted
        ? {
            confidential: true,
            chain: rail.rail === "flare" ? "flare-coston2" : "fhenix-arbitrum-sepolia",
            evaluator: rail.rail,
            mechanism: rail.rail === "flare" ? "tee" : "fhe",
          }
        : undefined;

      const res = await apiClient.createGovernancePolicy({
        name: name.trim(),
        type,
        description:
          description.trim() ||
          `${POLICY_TYPES.find((t) => t.id === type)?.label} policy`,
        rules: policyRules,
        metadata,
        approvalThreshold: approvalThreshold.trim() || undefined,
      });

      if (res.success) {
        mutate("/api/governance/policies");
        // Confirmation + handoff into the next step. Without this the form
        // just closes silently and the user is back at the policies list
        // with no signal anything happened (audit's #1 dead end).
        toast.success(`Policy created: ${name.trim()}`, {
          description: encrypted
            ? "Private policy registered. Test it with an agent or create another."
            : "Policy is now active. Test it against a real spend or attach it to an agent.",
          action: {
            label: "Test it",
            onClick: () => {
              if (typeof window !== "undefined") {
                window.location.href = "/governance/check";
              }
            },
          },
        });
        onClose();
      } else {
        setError("Failed to create policy");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create policy");
    } finally {
      setCreating(false);
    }
  }, [name, type, description, encrypted, rules, approvalThreshold, onClose, rail]);

  const selectedType = POLICY_TYPES.find((t) => t.id === type);

  return (
    <div
      className={`rounded-xl border p-5 space-y-4 ${
        encrypted
          ? "border-amber-200 dark:border-amber-800 bg-amber-50/30 dark:bg-amber-950/10"
          : "border-sky-200 dark:border-sky-800 bg-sky-50/30 dark:bg-sky-950/10"
      }`}
    >
      <div className="flex items-center justify-between">
        <h3 className="font-semibold flex items-center gap-2">
          {encrypted && <Lock className="h-4 w-4 text-amber-500" />}
          Create policy
        </h3>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

        {/* Start-from-template row. Same guidance pattern as the empty
            state on the page: pick a template, the form pre-fills, then
            edit anything you want before clicking Create. */}
        <div className="rounded-lg border bg-background/50 p-3 space-y-2">
          <div className="flex items-center gap-2">
            <Zap className="h-3.5 w-3.5 text-amber-500" />
            <span className="text-xs font-medium">Start from a template</span>
            {appliedTemplate && (
              <span className="text-[10px] text-muted-foreground ml-auto">
                Editing{" "}
                <span className="text-foreground font-medium">
                  {POLICY_TEMPLATES.find((t) => t.id === appliedTemplate)?.name}
                </span>{" "}
                — change anything below before saving
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {POLICY_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => applyTemplate(t)}
                className={`text-[11px] px-2 py-1 rounded-full border transition-colors flex items-center gap-1.5 ${
                  appliedTemplate === t.id
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground"
                }`}
              >
                <t.icon className="h-3 w-3" aria-hidden />
                <span>{t.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Name</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                encrypted
                  ? "e.g. Private DeFi Budget"
                  : "e.g. Daily Spend Limit"
              }
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium flex items-center gap-1.5">
              Type
              {selectedType && <HelpIcon helpKey={selectedType.helpKey} />}
            </label>
            <Select value={type} onValueChange={(v) => v && setType(v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {POLICY_TYPES.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium">Description</label>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={
              encrypted
                ? "Private budget — agent cannot see limits"
                : "What does this policy enforce?"
            }
          />
        </div>

        {/* Approval threshold — spends at/above this amount (in wei) are held
            pending explicit operator approval, then signed by the wallet's
            configured signing provider. Blank = no threshold gating. */}
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Approval threshold (wei)</label>
          <Input
            inputMode="numeric"
            value={approvalThreshold}
            onChange={(e) => setApprovalThreshold(e.target.value.trim())}
            placeholder="Optional — e.g. 1000000000000000000 (1 ETH, in wei)"
            className="font-mono text-sm"
          />
          <p className="text-[11px] text-muted-foreground">
            Spends at or above this amount (wei) are held for operator approval
            before signing. Leave blank for no threshold gating.
          </p>
        </div>

        {/* Encryption toggle */}
        <button
          type="button"
          onClick={() => setEncrypted(!encrypted)}
          className={`flex items-center gap-3 w-full p-3 rounded-lg border transition-colors text-left ${
            encrypted
              ? "border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/20"
              : "border-border hover:border-primary/30"
          }`}
        >
          <Lock
            className={`h-4 w-4 shrink-0 ${encrypted ? "text-amber-500" : "text-muted-foreground"}`}
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-medium">
                {rail.encryptTitle}
              </span>
              <HelpIcon helpKey="policy:encrypt" />
            </div>
            <p className="text-xs text-muted-foreground">
              {encrypted ? rail.encryptOnHint : rail.encryptOffHint}
            </p>
          </div>
          <div
            className={`w-9 h-5 rounded-full transition-colors shrink-0 flex items-center ${
              encrypted ? "bg-amber-500 justify-end" : "bg-muted justify-start"
            }`}
          >
            <div className="w-4 h-4 mx-0.5 rounded-full bg-white shadow-sm" />
          </div>
        </button>

        {encrypted ? (
          <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3">
            <p className="text-xs text-muted-foreground">
              {rail.encryptDetail}
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">
                  Daily limit (private)
                </label>
                <div className="flex items-center gap-2">
                  <Input disabled placeholder="Set on registration" className="text-xs" />
                  <EyeOff className="h-4 w-4 text-amber-500 shrink-0" />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">
                  Per-tx limit (private)
                </label>
                <div className="flex items-center gap-2">
                  <Input disabled placeholder="Set on registration" className="text-xs" />
                  <EyeOff className="h-4 w-4 text-amber-500 shrink-0" />
                </div>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Limits register privately on evaluation — agents see approve, hold, or deny only.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <label className="text-sm font-medium flex items-center gap-1.5">
                  Rules
                  <span className="text-xs text-muted-foreground font-normal">
                    ({rules.length})
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setVisualMode(!visualMode)}
                  className="text-[10px] px-2 py-0.5 rounded-full border border-border hover:border-primary/50 transition-colors"
                >
                  {visualMode ? "Text Mode" : "Visual Mode"}
                </button>
              </div>
              {rules.length < 5 && (
                <button
                  type="button"
                  onClick={addRule}
                  className="flex items-center gap-1 text-xs text-primary hover:underline"
                >
                  <Plus className="h-3 w-3" /> Add rule
                </button>
              )}
            </div>
            {rules.map((rule, idx) => {
              const visual = visualFromCondition(rule.condition);
              return (
                <div
                  key={idx}
                  className="p-3 rounded-lg bg-muted/30 space-y-3"
                >
                  {visualMode ? (
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr_auto_auto] gap-2 items-start">
                      <Select
                        value={visual.field}
                        onValueChange={(v) => v && updateVisualRule(idx, { field: v })}
                      >
                        <SelectTrigger className="text-sm">
                          <SelectValue placeholder="Field" />
                        </SelectTrigger>
                        <SelectContent>
                          {RULE_FIELDS.map((f) => (
                            <SelectItem key={f.id} value={f.id}>
                              {f.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Select
                        value={visual.operator}
                        onValueChange={(v) => v && updateVisualRule(idx, { operator: v })}
                      >
                        <SelectTrigger className="text-sm w-[140px]">
                          <SelectValue placeholder="Operator" />
                        </SelectTrigger>
                        <SelectContent>
                          {RULE_OPERATORS.map((o) => (
                            <SelectItem key={o.id} value={o.id}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Input
                        value={visual.value}
                        onChange={(e) => updateVisualRule(idx, { value: e.target.value })}
                        placeholder={visual.operator === "NOT IN" || visual.operator === "IN" ? "a, b, c" : "500"}
                        className="text-sm"
                      />

                      <Select
                        value={rule.action}
                        onValueChange={(v) => v && updateRule(idx, "action", v)}
                      >
                        <SelectTrigger className="text-sm w-[130px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {RULE_ACTIONS.map((a) => (
                            <SelectItem key={a.id} value={a.id}>
                              {a.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      {rules.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRule(idx)}
                          className="p-2 rounded-md text-muted-foreground hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_auto] gap-2 items-start">
                      <div className="space-y-1.5">
                        <Input
                          value={rule.condition}
                          onChange={(e) => updateRule(idx, "condition", e.target.value)}
                          placeholder="e.g. amount > 3000"
                          className="text-sm"
                        />
                        {idx === 0 && (
                          <div className="flex flex-wrap gap-1">
                            {RULE_PRESETS.map((p) => (
                              <button
                                key={p.condition}
                                type="button"
                                onClick={() => updateRule(idx, "condition", p.condition)}
                                className={`text-[10px] px-1.5 py-0.5 rounded-full border transition-colors ${
                                  rule.condition === p.condition
                                    ? "border-primary bg-primary/10 text-primary"
                                    : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground"
                                }`}
                              >
                                {p.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <Select
                        value={rule.action}
                        onValueChange={(v) => v && updateRule(idx, "action", v)}
                      >
                        <SelectTrigger className="w-[130px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="deny">Deny</SelectItem>
                          <SelectItem value="flag">Flag for review</SelectItem>
                          <SelectItem value="allow">Allow</SelectItem>
                        </SelectContent>
                      </Select>
                      {rules.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRule(idx)}
                          className="p-2 rounded-md text-muted-foreground hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {rule.condition && (
                    <div className="text-xs font-mono text-muted-foreground bg-muted/50 px-2 py-1 rounded">
                      Generated: {rule.condition} → {rule.action}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Plain-English summary — confirms what the user actually built
            before they click Create. Skipped for FHE policies since their
            rules live on-chain (no client-side rules to summarize). */}
        {!encrypted &&
          (() => {
            const phrases = rules
              .map((r) => humanizeRule(r))
              .filter((p): p is string => Boolean(p));
            if (phrases.length === 0) return null;
            return (
              <div className="rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/40 dark:bg-sky-950/20 p-3">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 text-sky-500 mt-0.5 shrink-0" />
                  <div className="text-xs text-muted-foreground space-y-0.5">
                    <div className="font-medium text-foreground">
                      What this policy does
                    </div>
                    <ul className="space-y-0.5">
                      {phrases.map((p, i) => (
                        <li key={i}>· {p}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            );
          })()}

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 text-sm text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={handleCreate}
            disabled={!name.trim() || creating}
          >
            {creating
              ? "Creating..."
              : encrypted
                ? "Create Private Policy"
                : "Create policy"}
          </Button>
        </div>
      </div>
  );
}
