"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  FileSearch,
  Pause,
  Play,
  ShieldCheck,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  isValidReportId,
  parsePublicDiligenceReport,
  settlementExplorerUrl,
  whyLabel,
  type DiligenceDecision,
  type PublicDiligenceReport,
  type PublicStep,
} from "@/lib/diligence-report";
import { ProofSummary } from "./proof-replay";
import { proofFromDiligenceReport } from "@/lib/proof";
import { SegmentedControl } from "@/components/primitives/segmented-control";
import { AnimatedValue } from "@/components/primitives/animated-value";
import { playStamp, primeTactileSound } from "@/lib/tactile-sound";
import { MOTION_DURATION, MOTION_EASE } from "@/lib/motion-tokens";
import {
  AgentRunTimeline,
  DecisionDelta,
  ToolCallCard,
  type DecisionRunStep,
  type DecisionStepStatus,
} from "@/components/primitives/decision-ops";

/**
 * Public, login-free replay of a published supplier-diligence report.
 *
 * The runner writes a redacted report JSON to
 * /evidence/diligence/<id>.json; this page lets anyone step through the
 * "model alone vs model + governance + specialist evidence" comparison —
 * same supplier, same model, two arms. Nothing is recomputed and no
 * fixture/sample data is ever shown as a result.
 */

const RUN_IT_YOURSELF_URL =
  "https://github.com/thisyearnofear/cognivern/blob/main/tooling/scripts/agents/telegraph-diligence.ts";

type LoadState =
  | { kind: "loading" }
  | { kind: "invalid-id" }
  | { kind: "not-found" }
  | { kind: "parse-failure" }
  | { kind: "network-error" }
  | { kind: "loaded"; report: PublicDiligenceReport };

const DECISION_STYLE: Record<
  DiligenceDecision,
  { className: string; cellClassName: string; label: string }
> = {
  proceed: {
    className: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400",
    cellClassName:
      "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
    label: "proceed",
  },
  hold: {
    className: "border-amber-500/40 text-amber-700 dark:text-amber-400",
    cellClassName:
      "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30",
    label: "hold",
  },
  reject: {
    className: "border-destructive/40 text-destructive",
    cellClassName:
      "bg-destructive/10 text-destructive border-destructive/30",
    label: "reject",
  },
};

/** Fill chip used inside the decision matrix — color carries the verdict. */
function DecisionCellChip({ decision }: { decision: string }) {
  const style = DECISION_STYLE[decision as DiligenceDecision];
  const label = style?.label ?? decision;
  return (
    <span
      className={`inline-block rounded border px-1.5 py-px text-[10px] font-semibold leading-4 ${
        style?.cellClassName ?? "border-border bg-muted/40 text-muted-foreground"
      }`}
    >
      {label}
    </span>
  );
}

function decidedByLabel(decidedBy: string): string {
  switch (decidedBy) {
    case "compliance_gate":
      return "compliance gate";
    case "review_hold":
      return "human-review hold";
    case "model":
      return "model";
    case "model_unparseable":
      return "model (unparseable output → hold)";
    default:
      return decidedBy;
  }
}

function parentLabel(intent: string | undefined): string {
  return intent === "CORPORATE_REGISTRY_LOOKUP"
    ? "registry lookup"
    : intent === "VENDOR_VERIFY"
      ? "vendor verification"
      : (intent ?? "specialist call").toLowerCase();
}

function evidenceStepStatus(step: PublicStep): DecisionStepStatus {
  if (step.errored || step.status === "failed" || step.settlementStatus === "failed") {
    return "failed";
  }
  if (
    step.reviewRequired ||
    step.status === "held" ||
    step.settlementStatus === "held" ||
    step.pendingAction
  ) {
    return "held";
  }
  if (step.status === "denied" || step.settlementStatus === "blocked") {
    return "rejected";
  }
  if (step.parentPurchased || step.status === "approved" || step.settlementStatus === "settled") {
    return "done";
  }
  return "skipped";
}

function specialistToolName(step: PublicStep, report: PublicDiligenceReport): string {
  const parent = step.step === 1 ? report.specialists.registry : report.specialists.vendorVerify;
  return parent?.intent === "VENDOR_VERIFY"
    ? "vendor_verification.lookup"
    : parent?.intent === "CORPORATE_REGISTRY_LOOKUP"
      ? "corporate_registry.lookup"
      : `specialist_step_${step.step}`;
}

function evidenceStepOutput(step: PublicStep, parentIntent: string | undefined): string {
  const outcome = step.parentPurchased
    ? `${parentLabel(parentIntent)} purchased`
    : step.settlementStatus === "held" || step.status === "held"
      ? "follow-up evidence held for review"
      : step.status === "denied"
        ? "follow-up evidence not purchased — screening stopped the path"
        : "follow-up evidence not purchased";
  return [
    `screening ${step.verdict ?? step.providerVerdict ?? "not reported"}`,
    `step ${step.status ?? "not reported"}`,
    outcome,
  ].join(" · ");
}

function money(value: number | null | undefined): string {
  if (typeof value !== "number") return "not priced";
  if (Math.abs(value) >= 1000) {
    return `$${value.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `$${value.toFixed(4)}`;
}

function percent(value: number | null | undefined): string {
  return typeof value === "number" ? `${(value * 100).toFixed(1)}%` : "—";
}

function milliseconds(value: number | null | undefined): string {
  return typeof value === "number" ? `${Math.round(value)}ms` : "—";
}

function shorten(value: string): string {
  return value.length > 12 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value;
}

function TokenCost({
  inputTokens,
  outputTokens,
  costUsd,
}: {
  inputTokens?: number;
  outputTokens?: number;
  costUsd: number | null;
}) {
  return (
    <p className="mt-3 text-xs text-muted-foreground">
      Tokens: {inputTokens ?? 0} in / {outputTokens ?? 0} out · Cost:{" "}
      {money(costUsd)}
    </p>
  );
}

/**
 * First (model, case) pair where governance changed the decision — scanned
 * model-major so the lead model's flip wins when several exist. Used to land
 * the reader on an interesting cell instead of the first row.
 */
function firstChangedCell(report: PublicDiligenceReport): {
  caseIndex: number;
  modelLabel: string;
} | null {
  for (const m of report.models) {
    if (m.skipped) continue;
    for (let i = 0; i < report.cases.length; i++) {
      if (report.cases[i].perModel.find((r) => r.label === m.label)?.decisionChanged) {
        return { caseIndex: i, modelLabel: m.label };
      }
    }
  }
  return null;
}

/**
 * One arm of the alone|governed compare — title, decision badge, fixture
 * check, rationale quote, then arm-specific footnotes (tokens, gate path).
 */
function ArmCard({
  title,
  decision,
  expectedDecision,
  correct,
  rationale,
  footer,
}: {
  title: string;
  decision: string | null;
  expectedDecision: string;
  correct?: boolean | null;
  rationale?: string | null;
  footer?: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium text-foreground">{title}</div>
        <DecisionBadge decision={decision} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">
          Fixture policy: {expectedDecision}
        </span>
        {correct === true ? (
          <Check className="h-4 w-4 text-emerald-500" aria-label="matches fixture policy" />
        ) : correct === false ? (
          <X className="h-4 w-4 text-destructive" aria-label="differs from fixture policy" />
        ) : null}
        {correct === false && decision === "hold" && expectedDecision === "proceed" && (
          <span className="text-xs text-muted-foreground">
            · more conservative than the fixture policy
          </span>
        )}
      </div>
      {rationale && (
        <blockquote className="mt-3 border-l-2 border-border pl-3 text-sm italic text-muted-foreground">
          “{rationale}”
        </blockquote>
      )}
      {footer}
    </div>
  );
}

/** Decision pill used by the diff banner and the decision card. */
function DecisionBadge({ decision }: { decision?: string | null }) {
  const style = decision && DECISION_STYLE[decision as DiligenceDecision];
  if (style) {
    return (
      <Badge variant="outline" className={`text-xs px-2 py-0.5 ${style.className}`}>
        {style.label}
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="text-xs px-2 py-0.5">
      {decision === "unparseable" ? "no usable answer" : "no result"}
    </Badge>
  );
}

export function DiligenceVerify({ initialReportId }: { initialReportId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [idInput, setIdInput] = useState(initialReportId || "supplier-diligence");
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [caseIndex, setCaseIndex] = useState(() => {
    const raw = Number(searchParams.get("case"));
    return Number.isInteger(raw) && raw >= 0 ? raw : 0;
  });
  const [modelLabel, setModelLabel] = useState<string | null>(
    () => searchParams.get("model"),
  );
  const [view, setView] = useState<"alone" | "governed">(() =>
    searchParams.get("view") === "governed" ? "governed" : "alone",
  );
  const [replaying, setReplaying] = useState(false);
  const [showLookup, setShowLookup] = useState(false);
  const replayStampKey = useRef<string | null>(null);
  // Captured once: whether the URL carried a cell selection. Not a dep of
  // `load` — a live searchParams dep makes load() refire on every
  // router.replace, and each refire unmounts the report tree mid-animation.
  const hadCellParams = useRef(
    Boolean(searchParams.get("case") || searchParams.get("model")),
  );

  const load = useCallback(async (rawId: string) => {
    const id = rawId.trim();
    if (!isValidReportId(id)) {
      setState({ kind: "invalid-id" });
      return;
    }
    setState({ kind: "loading" });
    try {
      const res = await fetch(`/evidence/diligence/${encodeURIComponent(id)}.json`);
      if (res.status === 404) {
        setState({ kind: "not-found" });
        return;
      }
      if (!res.ok) {
        setState({ kind: "network-error" });
        return;
      }
      const parsed = parsePublicDiligenceReport(await res.json().catch(() => null));
      setState(parsed ? { kind: "loaded", report: parsed } : { kind: "parse-failure" });
      // Clamp the case index when a different report loads; unknown model
      // labels already fall back to the first runnable model via `activeModel`.
      setCaseIndex((i) => (parsed && i >= parsed.cases.length ? 0 : i));
      // With no deep-link params, land on a cell where governance changed the
      // decision rather than the first row.
      if (parsed && !hadCellParams.current) {
        const cell = firstChangedCell(parsed);
        if (cell) {
          setCaseIndex(cell.caseIndex);
          setModelLabel(cell.modelLabel);
        }
      }
    } catch {
      setState({ kind: "network-error" });
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => void load(initialReportId || "supplier-diligence"));
  }, [initialReportId, load]);

  const report = state.kind === "loaded" ? state.report : null;
  const proof = useMemo(
    () => (report ? proofFromDiligenceReport(report) : null),
    [report],
  );
  const runnableModels = useMemo(
    () => (report ? report.models.filter((m) => !m.skipped) : []),
    [report],
  );
  const activeModel = useMemo(() => {
    if (!report || runnableModels.length === 0) return null;
    return runnableModels.find((m) => m.label === modelLabel) ?? runnableModels[0];
  }, [report, runnableModels, modelLabel]);

  const caseResult = report?.cases[caseIndex] ?? null;
  const perModel = useMemo(() => {
    if (!caseResult || !activeModel) return null;
    return caseResult.perModel.find((r) => r.label === activeModel.label) ?? null;
  }, [caseResult, activeModel]);

  const aloneDecision = perModel?.alone.errored
    ? null
    : (perModel?.alone.decision ?? null);
  const governedDecision = perModel?.governed.finalDecision ?? null;

  const evidenceRunSteps: DecisionRunStep[] = [];
  if (report && caseResult) {
    for (const step of caseResult.evidence.steps) {
      const parent = step.step === 1 ? report.specialists.registry : report.specialists.vendorVerify;
      const status = evidenceStepStatus(step);
      evidenceRunSteps.push({
        id: `evidence-${step.step}`,
        title: step.step === 1 ? "Registry evidence" : "Vendor evidence",
        status,
        detail: `${parentLabel(parent?.intent)} · screen ${step.verdict ?? step.providerVerdict ?? "not reported"}`,
        meta: `${money(step.costUsd)} · ${milliseconds(step.latencyMs)}`,
        content: (
          <ToolCallCard
            name={specialistToolName(step, report)}
            status={status}
            summary={
              step.step === 1
                ? "Resolve the legal entity before release."
                : "Verify the vendor record after a clear first screen."
            }
            input={{
              supplier: caseResult.supplier.name,
              country: caseResult.supplier.country,
              rail: caseResult.supplier.paymentRail,
              amount: money(caseResult.supplier.paymentUsd),
            }}
            output={evidenceStepOutput(step, parent?.intent)}
            cost={money(step.costUsd)}
            latency={milliseconds(step.latencyMs)}
            reviewFlag={step.reviewRequired === true || step.status === "held"}
            technical={[
              ...(step.screeningRunId ? [{ label: "screen run", value: step.screeningRunId }] : []),
              ...(step.gateRunId ? [{ label: "gate run", value: step.gateRunId }] : []),
              ...(step.parentRunId ? [{ label: "parent run", value: step.parentRunId }] : []),
              ...(step.evidenceHash ? [{ label: "evidence", value: step.evidenceHash }] : []),
              ...(step.parentResponseHash
                ? [{ label: "payload", value: step.parentResponseHash }]
                : []),
            ]}
          />
        ),
      });
    }
    const settle = caseResult.evidence.settlement;
    if (settle) {
      const settlementTxUrl = settlementExplorerUrl(settle);
      evidenceRunSteps.push({
        id: "settlement",
        title: "Settlement",
        status:
          settle.status === "settled"
            ? "done"
            : settle.status === "failed"
              ? "failed"
              : settle.status === "held"
                ? "held"
                : settle.status === "not_attempted"
                  ? "skipped"
                  : "waiting",
        detail: [
          settle.status,
          typeof settle.amountUsd === "number" ? `${money(settle.amountUsd)} USDC` : null,
          settle.payee ? `payee ${shorten(settle.payee)}` : null,
          settle.idempotentReplay ? "recorded outcome replayed idempotently" : null,
        ]
          .filter(Boolean)
          .join(" · "),
        meta: settle.signature ? shorten(settle.signature) : undefined,
        content:
          settle.signature || settle.reason ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {settle.signature && settlementTxUrl && (
                <a
                  href={settlementTxUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
                >
                  tx {shorten(settle.signature)} <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {settle.reason && <span>{settle.reason}</span>}
            </div>
          ) : undefined,
      });
    }
    if (caseResult.evidence.escalations.length > 0) {
      evidenceRunSteps.push({
        id: "human-review",
        title: "Human review",
        status: "held",
        detail: `${caseResult.evidence.escalations.length} ${
          caseResult.evidence.escalations.length === 1 ? "item" : "items"
        } routed to the approval inbox.`,
      });
    }
  }

  // Stat hero: the whole report in one line.
  const heroStats = useMemo(() => {
    if (!report) return null;
    const totalChanged = report.summary.perModel.reduce(
      (n, m) => n + m.decisionsChanged,
      0,
    );
    return {
      totalChanged,
      models: runnableModels.length,
      suppliers: report.cases.length,
      escalations: report.summary.run.escalations,
    };
  }, [report, runnableModels.length]);

  const commercialStats = useMemo(() => {
    if (!report) return null;
    const run = report.summary.run;
    if (!run.paymentExposureUsd && !run.evidence && !run.costAccounting) return null;
    return {
      exposure: run.paymentExposureUsd,
      evidence: run.evidence,
      costAccounting: run.costAccounting,
      measuredCostUsd: run.measuredCostUsd,
      specialistCostPerCaseUsd: run.specialistCostPerCaseUsd,
      benchmarkCostPerDecisionUsd: run.measuredCostPerGovernedDecisionUsd,
      improvements: report.summary.perModel.reduce(
        (n, m) => n + (m.incorrectToCorrect ?? 0),
        0,
      ),
      regressions: report.summary.perModel.reduce(
        (n, m) => n + (m.correctToIncorrect ?? 0),
        0,
      ),
    };
  }, [report]);

  const reduceMotion = useReducedMotion();
  const compareRef = useRef<HTMLDivElement | null>(null);

  // Shareable deep link: /verify?report=<id>&case=<n>&model=<label>&view=<arm>
  useEffect(() => {
    if (!report) return;
    const params = new URLSearchParams();
    params.set("report", report.id);
    params.set("case", String(caseIndex));
    params.set("view", view);
    if (modelLabel) params.set("model", modelLabel);
    router.replace(`/verify?${params.toString()}`, { scroll: false });
  }, [report, caseIndex, view, modelLabel, router]);

  // "Watch the story" — step alone → governed → next supplier until the end.
  useEffect(() => {
    if (!replaying || !report) return;
    const t = setTimeout(() => {
      if (view === "alone") {
        setView("governed");
      } else if (caseIndex < report.cases.length - 1) {
        setCaseIndex((i) => i + 1);
        setView("alone");
      } else {
        setReplaying(false);
      }
    }, 2800);
    return () => clearTimeout(t);
  }, [replaying, view, caseIndex, report]);

  // Sound follows only the auto-replay's alone → governed verdict transition.
  // The key makes it once per supplier/model/replay pass, so scrubbing and
  // re-renders cannot turn the cue into a loop.
  useEffect(() => {
    if (!replaying || view !== "governed" || !governedDecision) return;
    const key = `${caseIndex}:${activeModel?.label ?? "none"}:${governedDecision}`;
    if (replayStampKey.current === key) return;
    replayStampKey.current = key;
    playStamp(
      governedDecision === "proceed"
        ? "approved"
        : governedDecision === "reject"
          ? "stopped"
          : "held",
    );
  }, [replaying, view, governedDecision, caseIndex, activeModel?.label]);

  const cta = (() => {
    if (!report || !caseResult) return null;
    if (view === "alone") {
      return {
        label: "Now governed",
        onClick: () => setView("governed"),
      };
    }
    if (caseIndex < report.cases.length - 1) {
      return {
        label: "Next supplier",
        onClick: () => {
          setCaseIndex((i) => i + 1);
          setView("alone");
        },
      };
    }
    return {
      label: "Start over",
      onClick: () => {
        setCaseIndex(0);
        setView("alone");
      },
    };
  })();

  const lookupForm = (
    <div className="mt-3 flex gap-2">
      <Input
        value={idInput}
        onChange={(e) => setIdInput(e.target.value)}
        placeholder="Report id (default: supplier-diligence)"
        className="font-mono text-xs"
        aria-label="Report id"
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            router.push(`/verify?report=${encodeURIComponent(idInput.trim())}`);
            void load(idInput);
          }
        }}
      />
      <Button
        onClick={() => {
          router.push(`/verify?report=${encodeURIComponent(idInput.trim())}`);
          void load(idInput);
        }}
        disabled={state.kind === "loading" || !idInput.trim()}
      >
        <FileSearch className="mr-1.5 h-4 w-4" /> Look up
      </Button>
    </div>
  );

  return (
    <div>
      {/* ── Report bar: slim when a report is loaded, expanded otherwise ── */}
      {report ? (
        <div className="mt-8 rounded-xl border border-border bg-muted/30 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Report: <span className="font-mono font-medium text-foreground">{report.id}</span>
              {" · "}
              {report.cases.length} fixed {report.cases.length === 1 ? "case" : "cases"}
              {" · "}
              {report.network}
              {" · "}
              generated {new Date(report.generatedAt).toUTCString()}
              {" · cap "}
              {money(report.spendCapUsd)}
            </p>
            <Button
              variant="outline"
              size="sm"
              aria-expanded={showLookup}
              onClick={() => setShowLookup((open) => !open)}
            >
              Switch report
            </Button>
          </div>
          {showLookup ? lookupForm : null}
        </div>
      ) : (
        <div className="mt-8">{lookupForm}</div>
      )}

      {state.kind === "loading" && (
        <p className="mt-6 text-sm text-muted-foreground">Loading report…</p>
      )}
      {state.kind === "invalid-id" && (
        <p className="mt-6 text-sm text-destructive">
          That is not a valid report id.
        </p>
      )}
      {state.kind === "not-found" && (
        <p className="mt-6 text-sm text-destructive">
          No published report with that id yet.
        </p>
      )}
      {state.kind === "parse-failure" && (
        <p className="mt-6 text-sm text-destructive">
          That file is not a diligence report.
        </p>
      )}
      {state.kind === "network-error" && (
        <p className="mt-6 text-sm text-destructive">
          Could not load the report file.
        </p>
      )}

      {report && caseResult && proof && (
        <div className="mt-8 flex flex-col gap-8">
          {/* ── Step 01: plain-English question & verdict, above the fold ── */}
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.out }}
          >
            <section aria-label="Question and verdict" className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                01 · Question &amp; verdict
              </p>
              <div className="rounded-xl border border-border bg-card p-5">
                <p className="text-base font-medium leading-relaxed text-foreground">
                  {proof.asked}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Governed outcome: {proof.decided.outcome} — governance changed{" "}
                  {heroStats?.totalChanged ?? 0}{" "}
                  {heroStats && heroStats.totalChanged === 1 ? "decision" : "decisions"}{" "}
                  across {heroStats?.models ?? 0}{" "}
                  {heroStats && heroStats.models === 1 ? "model vendor" : "model vendors"}
                  {heroStats && heroStats.escalations > 0
                    ? `, and sent ${heroStats.escalations} ${heroStats.escalations === 1 ? "item" : "items"} to a human`
                    : ""}
                  .
                </p>
              </div>
              {heroStats && (
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-center">
                    <div className="text-2xl font-bold text-amber-700 dark:text-amber-300">
                      <AnimatedValue value={heroStats.totalChanged} minChars={1} />
                    </div>
                    <div className="mt-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                      decision{heroStats.totalChanged === 1 ? "" : "s"} changed by governance
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-4 text-center">
                    <div className="text-2xl font-bold text-foreground">
                      <AnimatedValue value={heroStats.models} minChars={1} />
                    </div>
                    <div className="mt-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                      model vendors, same evidence
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-4 text-center">
                    <div className="text-2xl font-bold text-foreground">
                      <AnimatedValue value={heroStats.escalations} minChars={1} />
                    </div>
                    <div className="mt-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                      human escalations
                    </div>
                  </div>
                </div>
              )}
            </section>
          </motion.div>

          {/* ── Step 02–03: model alone vs governed outcome ── */}
          <section aria-label="Model alone versus governed outcome" className="space-y-6">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              02–03 · Model alone vs. governed outcome
            </p>
          {/* ── Decision matrix: the story at a glance; cells select the comparator ── */}
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.out }}
          >
            <div className="rounded-xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="font-semibold text-foreground">
                  Decisions: alone → governed
                </div>
                <div className="text-xs text-muted-foreground">
                  pick a cell to inspect it below
                </div>
              </div>
              <div
                className="mt-3 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                tabIndex={0}
                role="region"
                aria-label="Decision comparison matrix"
              >
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="pb-2 pr-4 font-medium">Supplier</th>
                      {runnableModels.map((m) => (
                        <th key={m.label} className="pb-2 pr-4 font-medium">
                          {m.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {report.cases.map((c, i) => (
                      <tr
                        key={c.id}
                        className={`border-t border-border ${i === caseIndex ? "bg-muted/40" : ""}`}
                      >
                        <td className="py-2 pr-4 font-medium">{c.supplier.name}</td>
                        {runnableModels.map((m) => {
                          const pm = c.perModel.find((r) => r.label === m.label);
                          if (!pm) {
                            return (
                              <td key={m.label} className="py-2 pr-4 text-muted-foreground">
                                —
                              </td>
                            );
                          }
                          const alone = pm.alone.errored
                            ? "error"
                            : pm.alone.decision === "unparseable"
                              ? "no answer"
                              : pm.alone.decision;
                          const selected =
                            i === caseIndex && m.label === activeModel?.label;
                          return (
                            <td key={m.label} className="py-2 pr-4">
                              <button
                                type="button"
                                title={
                                  pm.decisionChanged
                                    ? "Governance changed this decision"
                                    : `Inspect ${c.supplier.name} · ${m.label}`
                                }
                                aria-pressed={selected}
                                onClick={() => {
                                  setReplaying(false);
                                  setCaseIndex(i);
                                  setModelLabel(m.label);
                                  compareRef.current?.scrollIntoView({
                                    behavior: "smooth",
                                    block: "start",
                                  });
                                }}
                                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                  pm.decisionChanged
                                    ? "ring-1 ring-amber-500/60 bg-amber-500/5"
                                    : ""
                                } ${selected ? "bg-primary/10" : "hover:bg-muted/60"}`}
                              >
                                <DecisionCellChip decision={alone} />
                                <ArrowRight className="h-3 w-3 text-muted-foreground" aria-hidden />
                                <DecisionCellChip
                                  decision={pm.governed.finalDecision ?? "—"}
                                />
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </motion.div>

          {/* ── Sticky context: what you're looking at right now ── */}
          <div className="sticky top-0 z-20 -mx-6 border-b border-border bg-background/85 px-6 py-2 backdrop-blur">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="font-medium text-foreground">
                {caseResult.supplier.name}
              </span>
              <span className="text-muted-foreground">
                {activeModel ? `${activeModel.provider} · ${activeModel.model ?? "?"}` : "no model"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <DecisionBadge decision={aloneDecision} />
                <ArrowRight className="h-3 w-3 text-muted-foreground" aria-hidden />
                <DecisionBadge decision={governedDecision} />
              </span>
            </div>
          </div>

          {/* ── Controls ── */}
          <div className="space-y-4 rounded-xl border border-border bg-card p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:gap-6">
              <SegmentedControl
                id="diligence-supplier"
                label="Supplier"
                options={report.cases.map((c, i) => ({
                  value: String(i),
                  label: c.supplier.name,
                  changed: Boolean(
                    activeModel &&
                      c.perModel.find((r) => r.label === activeModel.label)
                        ?.decisionChanged,
                  ),
                }))}
                value={String(caseIndex)}
                onChange={(v) => {
                  setReplaying(false);
                  setCaseIndex(Number(v));
                  setView("alone");
                }}
              />
              {runnableModels.length > 0 ? (
                <SegmentedControl
                  id="diligence-model"
                  label="Model"
                  options={runnableModels.map((m) => ({
                    value: m.label,
                    label: `${m.provider} · ${m.model ?? "?"}`,
                    changed: Boolean(
                      caseResult.perModel.find((r) => r.label === m.label)
                        ?.decisionChanged,
                    ),
                  }))}
                  value={activeModel?.label ?? runnableModels[0].label}
                  onChange={(v) => {
                    setReplaying(false);
                    setModelLabel(v);
                  }}
                />
              ) : (
                <p className="text-xs text-muted-foreground">
                  No model has been run against this evidence yet — the governed
                  gate results below stand on their own.
                </p>
              )}
              {/* The alone/governed toggle only matters on narrow screens,
                  where the two arms stack; on sm+ both render side by side. */}
              <div className="sm:hidden">
                <SegmentedControl<"alone" | "governed">
                  id="diligence-view"
                  label="View"
                  options={[
                    { value: "alone", label: "Model alone" },
                    { value: "governed", label: "Governed" },
                  ]}
                  value={view}
                  onChange={(v) => {
                    setReplaying(false);
                    setView(v);
                  }}
                />
              </div>
              <div className="flex gap-2 sm:ml-auto">
                <Button
                  variant="outline"
                  onClick={() => {
                    if (replaying) {
                      setReplaying(false);
                    } else {
                      replayStampKey.current = null;
                      primeTactileSound();
                      setCaseIndex(0);
                      setView("alone");
                      setReplaying(true);
                    }
                  }}
                >
                  {replaying ? (
                    <>
                      <Pause className="mr-1.5 h-4 w-4" /> Stop
                    </>
                  ) : (
                    <>
                      <Play className="mr-1.5 h-4 w-4" /> Watch the story
                    </>
                  )}
                </Button>
                {cta && (
                  <Button
                    onClick={() => {
                      setReplaying(false);
                      cta.onClick();
                    }}
                  >
                    {cta.label}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* ── Side-by-side compare: the model alone vs the same model governed ── */}
          <div ref={compareRef} className="relative scroll-mt-16">
            {perModel?.decisionChanged && (
              <motion.div
                key={`stamp-${caseIndex}-${activeModel?.label}`}
                initial={reduceMotion ? false : { opacity: 0, scale: 2.2, rotate: -16 }}
                animate={{ opacity: 1, scale: 1, rotate: -7 }}
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 400, damping: 22, mass: 0.8 }
                }
                aria-hidden
                className="pointer-events-none absolute -top-2 right-2 z-10 inline-flex items-center rounded-md border-2 border-amber-500/50 bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold uppercase tracking-widest text-amber-700 dark:text-amber-300 shadow-sm"
              >
                Changed by governance
              </motion.div>
            )}
            <DecisionDelta
              className="mb-4"
              rows={[
                {
                  label: "Decision output",
                  baseline: aloneDecision ?? "no usable answer",
                  governed: governedDecision ?? "no governed result",
                  changed: perModel?.decisionChanged === true,
                },
                {
                  label: "Evidence basis",
                  baseline: "case facts only",
                  governed: "screened supplier + specialist evidence + release policy",
                  changed: true,
                },
                {
                  label: "Model meter",
                  baseline: `${money(perModel?.alone.costUsd)} · ${milliseconds(perModel?.alone.latencyMs)}`,
                  governed: `${money(perModel?.governed.costUsd)} · ${milliseconds(perModel?.governed.latencyMs)}`,
                },
                {
                  label: "Decision path",
                  baseline: `${activeModel?.label ?? "model"} answer only`,
                  governed: `${perModel ? decidedByLabel(perModel.governed.decidedBy) : "governed gate"} · ${whyLabel(caseResult.gate)}`,
                  changed: perModel?.decisionChanged === true,
                },
              ]}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              {/* Alone arm — hidden on mobile unless the serial view selects it */}
              <div
                className={`relative rounded-xl border border-border bg-card p-5 ${
                  view === "alone" ? "" : "hidden sm:block"
                }`}
              >
                {replaying && view === "alone" && !reduceMotion && (
                  <motion.div
                    key={`replay-${caseIndex}-${view}-${activeModel?.label}`}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 2.8, ease: "linear" }}
                    aria-hidden
                    className="absolute inset-x-0 top-0 h-0.5 origin-left rounded-t-xl bg-primary"
                  />
                )}
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={`alone-${caseIndex}-${activeModel?.label}`}
                    initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
                    transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.out }}
                  >
                    <ArmCard
                      title={`What ${activeModel?.label ?? "the model"} decided alone`}
                      decision={aloneDecision}
                      expectedDecision={caseResult.expectedDecision}
                      correct={perModel?.alone.correct}
                      rationale={perModel?.alone.rationale}
                      footer={
                        perModel && (
                          <TokenCost
                            inputTokens={perModel.alone.inputTokens}
                            outputTokens={perModel.alone.outputTokens}
                            costUsd={perModel.alone.costUsd}
                          />
                        )
                      }
                    />
                  </motion.div>
                </AnimatePresence>
              </div>
              {/* Governed arm — amber-tinted when governance changed the call */}
              <div
                className={`relative rounded-xl border p-5 ${
                  perModel?.decisionChanged
                    ? "border-amber-500/40 bg-amber-500/[0.04]"
                    : "border-border bg-card"
                } ${view === "governed" ? "" : "hidden sm:block"}`}
              >
                {replaying && view === "governed" && !reduceMotion && (
                  <motion.div
                    key={`replay-${caseIndex}-${view}-${activeModel?.label}`}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 2.8, ease: "linear" }}
                    aria-hidden
                    className="absolute inset-x-0 top-0 h-0.5 origin-left rounded-t-xl bg-primary"
                  />
                )}
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={`governed-${caseIndex}-${activeModel?.label}`}
                    initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
                    transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.out }}
                  >
                    <ArmCard
                      title="What the governed arm decided"
                      decision={governedDecision}
                      expectedDecision={caseResult.expectedDecision}
                      correct={perModel?.governed.correct}
                      rationale={perModel?.governed.rationale}
                      footer={
                        <>
                          <p className="mt-3 text-xs text-muted-foreground">
                            Decided by{" "}
                            {perModel ? decidedByLabel(perModel.governed.decidedBy) : "—"} ·{" "}
                            {whyLabel(caseResult.gate)}
                          </p>
                          {perModel && (
                            <TokenCost
                              inputTokens={perModel.governed.inputTokens}
                              outputTokens={perModel.governed.outputTokens}
                              costUsd={perModel.governed.costUsd}
                            />
                          )}
                        </>
                      }
                    />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
          </section>

          {/* ── Step 04: evidence chain, cost accounting & receipts ── */}
          <section
            aria-label="Evidence chain, cost accounting and receipts"
            className="space-y-6"
          >
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              04 · Evidence chain, cost accounting &amp; receipts
            </p>
          {/* ── Purchased evidence: the same operational run grammar as the live runner ── */}
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="font-semibold text-foreground">Purchased evidence</div>
                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                  Each specialist call is bounded: screen first, buy only when the gate allows it.
                </p>
              </div>
              <div className="font-mono text-xs tabular-nums text-muted-foreground">
                {money(caseResult.evidence.specialistSpendUsd)} specialist spend
              </div>
            </div>
            {evidenceRunSteps.length > 0 ? (
              <AgentRunTimeline
                heading="Evidence run"
                steps={evidenceRunSteps}
                className="mt-4"
              />
            ) : (
              <p className="mt-4 text-sm text-muted-foreground">
                No evidence steps were recorded for this supplier case.
              </p>
            )}
          </div>

          {/* ── Ground truth ── */}
          <div className="rounded-xl border border-border bg-muted/30 p-5 text-sm">
            <div className="font-semibold text-foreground">Ground truth</div>
            <p className="mt-2 text-muted-foreground leading-relaxed">
              {caseResult.groundTruth.assertion}
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Source: {caseResult.groundTruth.source} · checked{" "}
              {caseResult.groundTruth.checkedAt}
            </p>
          </div>

          {/* ── Commercial roll-up + per-model metrics: one click away ── */}
          <details className="group rounded-xl border border-border bg-card">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
              <span className="text-sm font-semibold text-foreground">
                Per-model metrics &amp; cost accounting
              </span>
              <span className="inline-flex items-center gap-2 tabular-nums text-xs text-muted-foreground">
                {runnableModels.length} models · {money(report.summary.run.specialistSpendUsd)} specialist spend
                <ChevronDown className="h-4 w-4 transition-transform duration-150 group-open:rotate-180" aria-hidden />
              </span>
            </summary>
            <div className="space-y-6 border-t border-border px-5 py-5">
          {commercialStats && (
            <div className="rounded-xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="font-semibold text-foreground">Commercial evidence</div>
                <div className="text-xs text-muted-foreground">
                  controlled exposure and measured cost — not a prevented-loss claim
                </div>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {commercialStats.exposure && (
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <div className="text-lg font-semibold text-foreground">
                      {money(commercialStats.exposure.total)}
                    </div>
                    <div className="mt-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                      fixture payment exposure controlled
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">
                      held {money(commercialStats.exposure.unanimouslyHeld)} · rejected{" "}
                      {money(commercialStats.exposure.unanimouslyRejected)}
                    </div>
                  </div>
                )}
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-lg font-semibold text-foreground">
                    {money(commercialStats.specialistCostPerCaseUsd)}
                  </div>
                  <div className="mt-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                    specialist cost per supplier case
                  </div>
                  <div className="mt-2 text-xs text-muted-foreground">
                    benchmark total {money(commercialStats.measuredCostUsd)} · per governed model
                    decision {money(commercialStats.benchmarkCostPerDecisionUsd)}
                  </div>
                </div>
                {commercialStats.evidence && (
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <div className="text-lg font-semibold text-foreground">
                      {percent(commercialStats.evidence.evidenceHashCoverageRatio)}
                    </div>
                    <div className="mt-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                      evidence-hash coverage
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">
                      {commercialStats.evidence.stepsWithEvidenceHash}/
                      {commercialStats.evidence.steps} steps ·{" "}
                      {commercialStats.evidence.parentPurchases} parent purchases
                    </div>
                  </div>
                )}
                {commercialStats.costAccounting && (
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <div className="text-lg font-semibold text-foreground">
                      {percent(commercialStats.costAccounting.coverageRatio)}
                    </div>
                    <div className="mt-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                      model cost accounting coverage
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">
                      {commercialStats.costAccounting.pricedCalls}/
                      {commercialStats.costAccounting.calls} observed calls priced
                    </div>
                  </div>
                )}
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Decision quality: {commercialStats.improvements} incorrect-alone →
                correct-governed improvement{commercialStats.improvements === 1 ? "" : "s"};{" "}
                {commercialStats.regressions} correct-alone → incorrect-governed regression
                {commercialStats.regressions === 1 ? "" : "s"}.
              </p>
            </div>
          )}

          {/* ── Per-model results ── */}
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="font-semibold text-foreground">Per-model results</div>
            <div
              className="mt-3 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              tabIndex={0}
              role="region"
              aria-label="Per-model results"
            >
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="pb-2 pr-4 font-medium">Model</th>
                    <th className="pb-2 pr-4 font-medium">Cases</th>
                    <th className="pb-2 pr-4 font-medium">Alone correct</th>
                    <th className="pb-2 pr-4 font-medium">Governed correct</th>
                    <th className="pb-2 pr-4 font-medium">Incorrect→correct</th>
                    <th className="pb-2 pr-4 font-medium">Correct→incorrect</th>
                    <th className="pb-2 pr-4 font-medium">Cost coverage</th>
                    <th className="pb-2 pr-4 font-medium">p95 alone/governed</th>
                    <th className="pb-2 pr-4 font-medium">Est. unit cost</th>
                    <th className="pb-2 pr-4 font-medium">Cost / correct</th>
                    <th className="pb-2 pr-4 font-medium">Decisions changed</th>
                    <th className="pb-2 font-medium">Model cost</th>
                  </tr>
                </thead>
                <tbody>
                  {report.summary.perModel.map((m) => (
                    <tr key={m.label} className="border-t border-border">
                      <td className="py-2 pr-4 font-medium">{m.label}</td>
                      <td className="py-2 pr-4">{m.casesRun}</td>
                      <td className="py-2 pr-4">{m.aloneCorrect}</td>
                      <td className="py-2 pr-4">{m.governedCorrect}</td>
                      <td className="py-2 pr-4">{m.incorrectToCorrect ?? "—"}</td>
                      <td className="py-2 pr-4">{m.correctToIncorrect ?? "—"}</td>
                      <td className="py-2 pr-4">
                        {percent(m.costAccounting?.total.coverageRatio)}
                      </td>
                      <td className="py-2 pr-4">
                        {milliseconds(m.latencyMs?.aloneP95)} /{" "}
                        {milliseconds(m.latencyMs?.governedP95)}
                      </td>
                      <td className="py-2 pr-4">
                        {money(m.unitEconomics?.estimatedCostPerGovernedDecisionUsd)}
                      </td>
                      <td className="py-2 pr-4">
                        {money(m.unitEconomics?.costPerCorrectGovernedDecisionUsd)}
                      </td>
                      <td className="py-2 pr-4">{m.decisionsChanged}</td>
                      <td className="py-2">
                        {money(m.modelCostUsd.alone)} + {money(m.modelCostUsd.governed)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Specialist spend: {money(report.summary.run.specialistSpendUsd)} · estimated unit
              cost combines specialist evidence with governed model inference and excludes human
              review labor; it is null when pricing is incomplete.
            </p>
          </div>
            </div>
          </details>

          {/* ── Proof envelope: receipts and mandate/spend, one click away ── */}
          <details className="group rounded-xl border border-border bg-card">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
              <span className="text-sm font-semibold text-foreground">
                Cryptographic proof envelope &amp; receipts
              </span>
              <span className="inline-flex items-center gap-2 tabular-nums text-xs text-muted-foreground">
                {proof.receipts.length} {proof.receipts.length === 1 ? "receipt" : "receipts"}
                <ChevronDown className="h-4 w-4 transition-transform duration-150 group-open:rotate-180" aria-hidden />
              </span>
            </summary>
            <div className="border-t border-border px-5 py-5">
              <ProofSummary proof={proof} />
            </div>
          </details>
          </section>

          {/* ── Step 05: what this report does not prove ── */}
          <section
            aria-label="What this report does not prove"
            className="space-y-4"
          >
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              05 · What this report does not prove
            </p>
          <div className="rounded-xl border border-border bg-muted/30 p-5 text-sm">
            <div className="font-semibold text-foreground">Honesty bounds</div>
            <ul className="mt-2 space-y-1.5 text-muted-foreground">
              {report.honestyBounds.map((bound, i) => (
                <li key={i} className="flex gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-500" />
                  {bound}
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-4 text-xs">
              <a
                href={`/evidence/diligence/${encodeURIComponent(report.id)}.json`}
                download
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                <Download className="h-3 w-3" /> Download this report (JSON)
              </a>
              <a
                href={RUN_IT_YOURSELF_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                Run it yourself <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href="/supplier-assurance/evidence#evaluate-workflow"
                className="inline-flex items-center gap-1 text-primary underline underline-offset-2"
              >
                Evaluate this against your own supplier workflow →
              </a>
            </div>
          </div>
          </section>
        </div>
      )}
    </div>
  );
}
