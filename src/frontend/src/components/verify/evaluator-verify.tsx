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
 * Interactive workbench for the public `verify_task_result` evaluator.
 * Scenarios run a deterministic local preview of the same fail-closed rules
 * the API enforces; the live call posts to the public MCP endpoint and shows
 * the returned evidence hash and CRE attestation.
 */

const MCP_URL =
  "https://api.cognivern.persidian.com/api/mcp/telegraph-verification/verify_task_result";
const X402_URL =
  "https://api.cognivern.persidian.com/api/mcp/telegraph-verification/monad-x402/evidence";

type ScenarioId = "clear" | "missing-approval" | "failed-check";

interface Check {
  name: string;
  status: "pass" | "fail" | "missing" | "unknown";
  required: boolean;
}

interface Scenario {
  id: ScenarioId;
  label: string;
  body: Record<string, unknown>;
  checks: Check[];
}

const SCENARIOS: Scenario[] = [
  {
    id: "clear",
    label: "Verified clear task",
    checks: [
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
    checks: [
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
    checks: [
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

type Verdict = "correct" | "incorrect" | "incomplete" | "unverifiable";

function evaluateLocally(scenario: Scenario) {
  const required = scenario.checks.filter((c) => c.required);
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

  let verdict: Verdict;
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
    verdict,
    releaseAction,
    reasons,
    completeness: {
      requiredTotal: required.length,
      requiredPassed: required.filter((c) => c.status === "pass").length,
      ratio: required.length
        ? required.filter((c) => c.status === "pass").length / required.length
        : null,
    },
    stamp: releaseAction === "accept" ? "approved" : releaseAction === "reject" ? "denied" : "held",
  } as const;
}

const VERDICT_STYLE: Record<Verdict, string> = {
  correct: "text-emerald-700 border-emerald-300 bg-emerald-50 dark:text-emerald-400 dark:border-emerald-800 dark:bg-emerald-950/40",
  incorrect: "text-red-700 border-red-300 bg-red-50 dark:text-red-400 dark:border-red-800 dark:bg-red-950/40",
  incomplete: "text-amber-800 border-amber-300 bg-amber-50 dark:text-amber-300 dark:border-amber-800 dark:bg-amber-950/40",
  unverifiable: "text-muted-foreground border-border bg-muted/40",
};

const CHECK_ICON = {
  pass: <Check className="h-3 w-3" aria-hidden />,
  fail: <CircleAlert className="h-3 w-3" aria-hidden />,
  missing: <Minus className="h-3 w-3" aria-hidden />,
  unknown: <Minus className="h-3 w-3" aria-hidden />,
} as const;

interface LiveResult {
  evidenceHash?: string;
  attestation?: { trustLevel?: string; signer?: string | null };
}

export function EvaluatorVerify() {
  const reduceMotion = useReducedMotion() ?? false;
  const [scenarioId, setScenarioId] = useState<ScenarioId>("clear");
  const scenario = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0];
  const preview = useMemo(() => evaluateLocally(scenario), [scenario]);

  const [calling, setCalling] = useState(false);
  const [liveResult, setLiveResult] = useState<LiveResult | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  const callLive = async () => {
    setCalling(true);
    setLiveResult(null);
    setLiveError(null);
    try {
      const res = await fetch(MCP_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(scenario.body),
      });
      if (!res.ok) {
        setLiveError(
          `Endpoint returned ${res.status} — the public API may not have deployed verify_task_result yet.`,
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
      setLiveError("Could not reach the public API — it may not have deployed verify_task_result yet.");
    } finally {
      setCalling(false);
    }
  };

  const curlMcp = `curl -s ${MCP_URL} \\
  -H 'Content-Type: application/json' \\
  -d '${JSON.stringify({ task: { objective: "..." }, candidate: { decision: "approve" } })}'`;

  const curlX402 = `curl -s ${X402_URL} \\
  -H 'Content-Type: application/json' \\
  -H 'X-Payment: <x402 exact-evm payment>' \\
  -d '${JSON.stringify({ mode: "task_verification", task: { objective: "..." }, candidate: {} })}'
# $0.001 USDC on Monad testnet, settled before evidence is released`;

  return (
    <div className="mt-8 space-y-6">
      <SegmentedControl
        id="evaluator-scenario"
        label="Scenario"
        options={SCENARIOS.map((s) => ({ value: s.id, label: s.label }))}
        value={scenarioId}
        onChange={(next) => {
          setScenarioId(next);
          setLiveResult(null);
          setLiveError(null);
        }}
      />

      <div className="rounded-xl border border-border/60 bg-card p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Required checks
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {scenario.checks.map((check) => (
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
          key={scenarioId}
          initial={reduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
          transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.out }}
          className="relative rounded-xl border border-border/60 bg-card p-5"
        >
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="outline" className={VERDICT_STYLE[preview.verdict]}>
              {preview.verdict}
            </Badge>
            <span className="text-sm font-medium text-foreground">
              release: {preview.releaseAction}
            </span>
            {preview.completeness.ratio !== null && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {preview.completeness.requiredPassed}/{preview.completeness.requiredTotal} required checks passed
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
          <DecisionStamp
            decision={preview.stamp}
            className="pointer-events-none mt-3 sm:absolute sm:right-5 sm:top-5 sm:mt-0"
          />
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
      </div>

      <details className="rounded-xl border border-border/60 bg-card p-5 text-sm">
        <summary className="cursor-pointer text-sm font-semibold text-foreground">
          curl examples
        </summary>
        <div className="mt-3 space-y-4">
          <div>
            <p className="mb-1 text-xs text-muted-foreground">
              Free MCP tool — POST /api/mcp/telegraph-verification/verify_task_result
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
