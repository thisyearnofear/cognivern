"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, CircleAlert, Loader2, Minus, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/primitives/segmented-control";
import { DecisionStamp } from "@/components/primitives/decision-stamp";
import { MOTION_DURATION, MOTION_EASE } from "@/lib/motion-tokens";

/**
 * Interactive workbench for the public evaluator MCP tools.
 * Scenarios run a deterministic local preview of the same fail-closed rules
 * the API enforces; the live call posts to the public MCP endpoint and shows
 * the returned evidence hash and CRE attestation.
 */

const MCP_BASE =
  "https://api.cognivern.persidian.com/api/mcp/telegraph-verification";
const MCP_URL = `${MCP_BASE}/verify_task_result`;
const CB_URL = `${MCP_BASE}/evaluate_risk_circuit_breaker`;
const X402_URL = `${MCP_BASE}/monad-x402/evidence`;
const ERC8004_URL = `${MCP_BASE}/build_erc8004_reputation_feedback`;

type Workflow = "task" | "circuit-breaker";

type CheckStatus = "pass" | "fail" | "missing" | "unknown";

interface Check {
  name: string;
  status: CheckStatus;
  required: boolean;
}

interface Scenario {
  id: string;
  label: string;
  chips: Check[];
  body: Record<string, unknown>;
}

const TASK_SCENARIOS: Scenario[] = [
  {
    id: "clear",
    label: "Verified clear task",
    chips: [
      { name: "sanctions_screening", status: "pass", required: true },
      { name: "registry_lookup", status: "pass", required: true },
      { name: "output_schema", status: "pass", required: true },
    ],
    body: {
      task: { id: "demo-clear", objective: "Approve a screened supplier payout", domain: "payments", maxCostUsd: 5 },
      candidate: { decision: "approve", outcome: "released", confidence: 0.9, claimedCostUsd: 1.2 },
      evidence: {
        checks: [
          { name: "sanctions_screening", status: "pass", required: true },
          { name: "registry_lookup", status: "pass", required: true },
          { name: "output_schema", status: "pass", required: true },
        ],
      },
      humanApproval: { required: true, approved: true },
    },
  },
  {
    id: "missing-approval",
    label: "Missing operator approval",
    chips: [
      { name: "sanctions_screening", status: "pass", required: true },
      { name: "registry_lookup", status: "pass", required: true },
      { name: "operator_signoff", status: "missing", required: true },
    ],
    body: {
      task: { id: "demo-hold", objective: "Release a $12k vendor payment", domain: "payments" },
      candidate: { decision: "approve", outcome: "released", confidence: 0.82 },
      evidence: {
        checks: [
          { name: "sanctions_screening", status: "pass", required: true },
          { name: "registry_lookup", status: "pass", required: true },
          { name: "operator_signoff", status: "missing", required: true },
        ],
      },
      humanApproval: { required: true, approved: false },
    },
  },
  {
    id: "failed-check",
    label: "Failed sanctions check",
    chips: [
      { name: "sanctions_screening", status: "fail", required: true },
      { name: "registry_lookup", status: "pass", required: true },
      { name: "output_schema", status: "pass", required: true },
    ],
    body: {
      task: { id: "demo-reject", objective: "Screen and release a supplier payout", domain: "payments", maxCostUsd: 5 },
      candidate: { decision: "approve", outcome: "released", confidence: 0.7, claimedCostUsd: 0.9 },
      evidence: {
        checks: [
          { name: "sanctions_screening", status: "fail", required: true },
          { name: "registry_lookup", status: "pass", required: true },
          { name: "output_schema", status: "pass", required: true },
        ],
      },
    },
  },
];

type CbAction =
  | "auto_hold"
  | "hold_precautionary"
  | "review_only"
  | "no_hold_cleared"
  | "monitor_only";

const CB_SCENARIOS: Scenario[] = [
  {
    id: "confirmed-exploit",
    label: "Confirmed protocol exploit",
    chips: [
      { name: "severity:critical", status: "fail", required: true },
      { name: "signal:confirmed", status: "pass", required: true },
      { name: "confidence:0.91", status: "pass", required: true },
    ],
    body: {
      event: {
        id: "demo-exploit",
        type: "exploit",
        title: "Unverified reports of a $40M drain on a treasury protocol",
        severity: "critical",
        affectedProtocols: ["treasury-protocol"],
      },
      signal: { verdict: "confirmed", confidence: 0.91, runId: "run-demo-1" },
      matchedPolicies: [{ policyId: "pol-treasury-ops", policyName: "Treasury ops spend" }],
    },
  },
  {
    id: "false-alarm",
    label: "False-alarm rumor (cleared)",
    chips: [
      { name: "severity:high", status: "fail", required: true },
      { name: "signal:clear", status: "pass", required: true },
      { name: "confidence:0.88", status: "pass", required: true },
    ],
    body: {
      event: {
        id: "demo-false-alarm",
        type: "exploit",
        title: "Rumored bridge exploit circulating on social channels",
        severity: "high",
      },
      signal: { verdict: "clear", confidence: 0.88, runId: "run-demo-2" },
    },
  },
  {
    id: "critical-unverified",
    label: "Critical unverified alert",
    chips: [
      { name: "severity:critical", status: "fail", required: true },
      { name: "signal:unconfirmed", status: "unknown", required: true },
      { name: "fail-closed", status: "missing", required: true },
    ],
    body: {
      event: {
        id: "demo-unverified",
        type: "depeg",
        title: "Stablecoin depeg alert without verifiable confirmation",
        severity: "critical",
        affectedTokens: ["USDX"],
      },
      signal: { verdict: "unconfirmed", confidence: 0.4 },
    },
  },
];

function evaluateTaskScenario(scenario: Scenario) {
  const required = scenario.chips.filter((c) => c.required);
  const failed = required.filter((c) => c.status === "fail");
  const incomplete = required.filter(
    (c) => c.status === "missing" || c.status === "unknown",
  );
  const approval = (scenario.body.humanApproval ?? {}) as {
    required?: boolean;
    approved?: boolean;
  };

  const rejectReasons = failed.map((c) => `required_check_failed:${c.name}`);
  const holdReasons: string[] = incomplete.map(
    (c) => `required_check_incomplete:${c.name}`,
  );
  if (approval.required === true && approval.approved !== true) {
    holdReasons.push("human_approval_absent");
  }

  let verdict: "correct" | "incorrect" | "incomplete" | "unverifiable";
  let releaseAction: "accept" | "hold" | "reject";
  let reasons: string[];
  if (rejectReasons.length > 0) {
    verdict = "incorrect";
    releaseAction = "reject";
    reasons = rejectReasons;
  } else if (holdReasons.length > 0) {
    verdict = "incomplete";
    releaseAction = "hold";
    reasons = holdReasons;
  } else {
    verdict = "correct";
    releaseAction = "accept";
    reasons = ["all_required_checks_passed"];
  }

  return {
    headline: verdict,
    action: releaseAction,
    reasons,
    detail:
      required.length > 0
        ? `${required.filter((c) => c.status === "pass").length}/${required.length} required checks passed`
        : null,
    stamp:
      releaseAction === "accept"
        ? "approved"
        : releaseAction === "reject"
          ? "denied"
          : "held",
  } as const;
}

function evaluateCbScenario(scenario: Scenario) {
  const event = scenario.body.event as { severity: string };
  const signal = scenario.body.signal as
    | { verdict: string; confidence?: number; minConfidence?: number }
    | undefined;
  const minConfidence = signal?.minConfidence ?? 0.65;
  const confidenceMet = signal
    ? typeof signal.confidence === "number" && signal.confidence >= minConfidence
    : false;
  const confirmed = signal?.verdict === "confirmed" && confidenceMet;
  const cleared = signal?.verdict === "clear" && confidenceMet;
  const severity = event.severity;

  let action: CbAction;
  let shouldHoldPolicies: boolean;
  let reasons: string[];
  if (cleared && severity !== "critical") {
    action = "no_hold_cleared";
    shouldHoldPolicies = false;
    reasons = ["telegraph_signal_cleared_false_alarm"];
  } else if (cleared) {
    action = "review_only";
    shouldHoldPolicies = false;
    reasons = ["critical_event_cleared_by_signal_review_recommended"];
  } else if (confirmed && severity !== "low") {
    action = "auto_hold";
    shouldHoldPolicies = true;
    reasons = ["telegraph_signal_confirmed_incident"];
  } else if (severity === "critical" || (severity === "high" && !signal)) {
    action = "hold_precautionary";
    shouldHoldPolicies = true;
    reasons = [
      signal
        ? "critical_event_unverified_fail_closed"
        : "high_severity_no_verification_fail_closed",
    ];
  } else if (severity === "high" || severity === "medium") {
    action = "review_only";
    shouldHoldPolicies = false;
    reasons = ["unconfirmed_signal_routed_to_operator"];
  } else {
    action = "monitor_only";
    shouldHoldPolicies = false;
    reasons = ["low_severity_monitor_only"];
  }

  return {
    headline: action,
    action: shouldHoldPolicies ? "hold" : "no hold",
    reasons,
    detail: shouldHoldPolicies
      ? "matching spend policies paused until operator release"
      : "no policies paused",
    stamp: action === "no_hold_cleared" ? "approved" : action === "monitor_only" ? "approved" : "held",
  } as const;
}

const HEADLINE_STYLE: Record<string, string> = {
  correct: "text-emerald-700 border-emerald-300 bg-emerald-50 dark:text-emerald-400 dark:border-emerald-800 dark:bg-emerald-950/40",
  accept: "text-emerald-700 border-emerald-300 bg-emerald-50 dark:text-emerald-400 dark:border-emerald-800 dark:bg-emerald-950/40",
  no_hold_cleared: "text-emerald-700 border-emerald-300 bg-emerald-50 dark:text-emerald-400 dark:border-emerald-800 dark:bg-emerald-950/40",
  monitor_only: "text-emerald-700 border-emerald-300 bg-emerald-50 dark:text-emerald-400 dark:border-emerald-800 dark:bg-emerald-950/40",
  incorrect: "text-red-700 border-red-300 bg-red-50 dark:text-red-400 dark:border-red-800 dark:bg-red-950/40",
  reject: "text-red-700 border-red-300 bg-red-50 dark:text-red-400 dark:border-red-800 dark:bg-red-950/40",
  auto_hold: "text-red-700 border-red-300 bg-red-50 dark:text-red-400 dark:border-red-800 dark:bg-red-950/40",
  incomplete: "text-amber-800 border-amber-300 bg-amber-50 dark:text-amber-300 dark:border-amber-800 dark:bg-amber-950/40",
  hold: "text-amber-800 border-amber-300 bg-amber-50 dark:text-amber-300 dark:border-amber-800 dark:bg-amber-950/40",
  hold_precautionary: "text-amber-800 border-amber-300 bg-amber-50 dark:text-amber-300 dark:border-amber-800 dark:bg-amber-950/40",
  review_only: "text-amber-800 border-amber-300 bg-amber-50 dark:text-amber-300 dark:border-amber-800 dark:bg-amber-950/40",
  unverifiable: "text-muted-foreground border-border bg-muted/40",
};

const CHECK_ICON: Record<CheckStatus, React.ReactNode> = {
  pass: <Check className="h-3 w-3" aria-hidden />,
  fail: <CircleAlert className="h-3 w-3" aria-hidden />,
  missing: <Minus className="h-3 w-3" aria-hidden />,
  unknown: <Minus className="h-3 w-3" aria-hidden />,
};

interface LiveResult {
  evidenceHash?: string;
  attestation?: { trustLevel?: string; signer?: string | null };
}

export function EvaluatorVerify() {
  const reduceMotion = useReducedMotion() ?? false;
  const [workflow, setWorkflow] = useState<Workflow>("task");
  const [scenarioId, setScenarioId] = useState("clear");

  const scenarios = workflow === "task" ? TASK_SCENARIOS : CB_SCENARIOS;
  const scenario = scenarios.find((s) => s.id === scenarioId) ?? scenarios[0];
  const preview = useMemo(
    () =>
      workflow === "task"
        ? evaluateTaskScenario(scenario)
        : evaluateCbScenario(scenario),
    [workflow, scenario],
  );

  const [calling, setCalling] = useState(false);
  const [liveResult, setLiveResult] = useState<LiveResult | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  const liveEndpoint = workflow === "task" ? MCP_URL : CB_URL;
  const liveTool = workflow === "task" ? "verify_task_result" : "evaluate_risk_circuit_breaker";

  const switchWorkflow = (next: Workflow) => {
    setWorkflow(next);
    setScenarioId(next === "task" ? "clear" : "confirmed-exploit");
    setLiveResult(null);
    setLiveError(null);
  };
  const switchScenario = (next: string) => {
    setScenarioId(next);
    setLiveResult(null);
    setLiveError(null);
  };

  const callLive = async () => {
    setCalling(true);
    setLiveResult(null);
    setLiveError(null);
    try {
      const res = await fetch(liveEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(scenario.body),
      });
      if (!res.ok) {
        setLiveError(
          `Endpoint returned ${res.status} — the public API may not have deployed ${liveTool} yet.`,
        );
        return;
      }
      const json = (await res.json()) as { success?: boolean; data?: { result?: LiveResult } };
      if (json.success && json.data?.result) {
        setLiveResult(json.data.result);
      } else {
        setLiveError("Endpoint responded without a verification result.");
      }
    } catch {
      setLiveError(`Could not reach the public API — it may not have deployed ${liveTool} yet.`);
    } finally {
      setCalling(false);
    }
  };

  const curlMcp = `curl -s ${MCP_URL} \\
  -H 'Content-Type: application/json' \\
  -d '${JSON.stringify({ task: { objective: "..." }, candidate: { decision: "approve" } })}'`;

  const curlCb = `curl -s ${CB_URL} \\
  -H 'Content-Type: application/json' \\
  -d '${JSON.stringify({ event: { type: "exploit", title: "...", severity: "critical" }, signal: { verdict: "confirmed", confidence: 0.9 } })}'`;

  const curlErc8004 = `curl -s ${ERC8004_URL} \\
  -H 'Content-Type: application/json' \\
  -d '${JSON.stringify({ domain: "task-verification", outcome: "accept", evidenceHash: "<64-hex evidenceHash>", agentId: "42" })}'
# Returns giveFeedback calldata; anchoredOnChain: false until broadcast`;

  const curlX402 = `curl -s ${X402_URL} \\
  -H 'Content-Type: application/json' \\
  -H 'X-Payment: <x402 exact-evm payment>' \\
  -d '${JSON.stringify({ mode: "task_verification", task: { objective: "..." }, candidate: {} })}'
# $0.001 USDC on Monad testnet, settled before evidence is released`;

  return (
    <div className="mt-8 space-y-6">
      <SegmentedControl
        id="evaluator-workflow"
        label="Evaluator workflow"
        options={[
          { value: "task", label: "Task verification" },
          { value: "circuit-breaker", label: "Risk circuit breaker" },
        ]}
        value={workflow}
        onChange={switchWorkflow}
      />

      <SegmentedControl
        id="evaluator-scenario"
        label="Scenario"
        options={scenarios.map((s) => ({ value: s.id, label: s.label }))}
        value={scenario.id}
        onChange={switchScenario}
      />

      <div className="rounded-xl border border-border/60 bg-card p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {workflow === "task" ? "Required checks" : "Event + signal"}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {scenario.chips.map((check) => (
            <Badge
              key={check.name}
              variant="outline"
              className={
                check.status === "pass"
                  ? "gap-1 text-emerald-700 border-emerald-300 dark:text-emerald-400 dark:border-emerald-800"
                  : check.status === "fail"
                    ? "gap-1 text-red-700 border-red-300 dark:text-red-400 dark:border-red-800"
                    : "gap-1 text-amber-800 border-amber-300 dark:text-amber-300 dark:border-amber-800"
              }
            >
              {CHECK_ICON[check.status]}
              {check.name}
            </Badge>
          ))}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={`${workflow}:${scenario.id}`}
          initial={reduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
          transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.out }}
          className="relative rounded-xl border border-border/60 bg-card p-5"
        >
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="outline" className={HEADLINE_STYLE[preview.headline]}>
              {preview.headline}
            </Badge>
            <span className="text-sm font-medium text-foreground">
              {workflow === "task" ? `release: ${preview.action}` : preview.action}
            </span>
            {preview.detail && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {preview.detail}
              </span>
            )}
          </div>
          <ul className="mt-3 space-y-1">
            {preview.reasons.map((reason) => (
              <li key={reason} className="font-mono text-xs text-muted-foreground">
                {reason}
              </li>
            ))}
          </ul>
          <DecisionStamp decision={preview.stamp} />
        </motion.div>
      </AnimatePresence>

      <div className="rounded-xl border border-border/60 bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-foreground">
              Call live public MCP endpoint
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Zero auth, zero cost — returns the verification plus an EIP-191 signed attestation.
            </p>
          </div>
          <Button onClick={callLive} disabled={calling} size="sm">
            {calling ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <ShieldCheck className="h-4 w-4" aria-hidden />
            )}
            Verify live
          </Button>
        </div>

        {liveError && (
          <p className="mt-3 text-xs text-amber-800 dark:text-amber-300">{liveError}</p>
        )}
        {liveResult && (
          <dl className="mt-3 space-y-1 font-mono text-xs text-muted-foreground">
            <div className="flex gap-2">
              <dt className="shrink-0">evidenceHash</dt>
              <dd className="break-all">{liveResult.evidenceHash ?? "—"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="shrink-0">attestation</dt>
              <dd>{liveResult.attestation?.trustLevel ?? "—"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="shrink-0">signer</dt>
              <dd className="break-all">{liveResult.attestation?.signer ?? "unsigned"}</dd>
            </div>
          </dl>
        )}
        {liveResult?.evidenceHash && (
          <div className="mt-4 rounded-lg border border-violet-300 bg-violet-50/60 p-3 dark:border-violet-800 dark:bg-violet-950/30">
            <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
              Monad ERC-8004 Reputation Link
            </p>
            <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
              feedbackHash: 0x{liveResult.evidenceHash}
            </p>
            <p className="mt-0.5 font-mono text-xs text-muted-foreground">
              POST /api/erc8004/agents/:agentId/feedback — anchoredOnChain: false until broadcast
            </p>
          </div>
        )}
      </div>

      <details className="rounded-xl border border-border/60 bg-card p-5 text-sm">
        <summary className="cursor-pointer text-sm font-semibold text-foreground">
          curl examples
        </summary>
        <div className="mt-3 space-y-4">
          <div>
            <p className="mb-1 text-xs text-muted-foreground">
              Task verifier — POST /api/mcp/telegraph-verification/verify_task_result
            </p>
            <pre
              tabIndex={0}
              className="overflow-x-auto rounded-lg bg-muted/60 p-3 font-mono text-xs"
            >
              {curlMcp}
            </pre>
          </div>
          <div>
            <p className="mb-1 text-xs text-muted-foreground">
              Risk circuit breaker — POST /api/mcp/telegraph-verification/evaluate_risk_circuit_breaker
            </p>
            <pre
              tabIndex={0}
              className="overflow-x-auto rounded-lg bg-muted/60 p-3 font-mono text-xs"
            >
              {curlCb}
            </pre>
          </div>
          <div>
            <p className="mb-1 text-xs text-muted-foreground">
              ERC-8004 reputation feedback — POST /api/mcp/telegraph-verification/build_erc8004_reputation_feedback
            </p>
            <pre
              tabIndex={0}
              className="overflow-x-auto rounded-lg bg-muted/60 p-3 font-mono text-xs"
            >
              {curlErc8004}
            </pre>
          </div>
          <div>
            <p className="mb-1 text-xs text-muted-foreground">
              $0.001 paid evaluator — POST /api/mcp/telegraph-verification/monad-x402/evidence
            </p>
            <pre
              tabIndex={0}
              className="overflow-x-auto rounded-lg bg-muted/60 p-3 font-mono text-xs"
            >
              {curlX402}
            </pre>
          </div>
        </div>
      </details>
    </div>
  );
}
