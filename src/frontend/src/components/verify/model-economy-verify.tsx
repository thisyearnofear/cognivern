"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Badge } from "@/components/ui/badge";
import { SegmentedControl } from "@/components/primitives/segmented-control";
import { parsePublicDiligenceReport } from "@/lib/diligence-report";
import {
  deriveModelEconomyLeaderboard,
  type ModelEconomySort,
  type ModelEconomyStatus,
} from "@/lib/model-economy";
import { MOTION_DURATION, MOTION_EASE } from "@/lib/motion-tokens";
import { formatUsd } from "@/lib/budget-format";

/**
 * Cost-Per-Verified-Answer leaderboard over a published supplier-diligence
 * report: identical evidence, identical cases, model-by-model cost,
 * accuracy, latency, and reliability. Degraded providers can never rank
 * above fully priced models.
 */

const REPORTS = [
  { value: "open", label: "4-case open-model matrix", file: "supplier-diligence-open-models" },
  { value: "baseline", label: "1-case canonical baseline", file: "supplier-diligence" },
] as const;

const STATUS_BADGE: Record<ModelEconomyStatus, { label: string; className: string }> = {
  priced_complete: {
    label: "100% priced",
    className: "text-emerald-700 border-emerald-300 dark:text-emerald-400 dark:border-emerald-800",
  },
  partial_pricing: {
    label: "partial pricing",
    className: "text-amber-800 border-amber-300 dark:text-amber-300 dark:border-amber-800",
  },
  provider_degraded: {
    label: "provider degraded",
    className: "text-red-700 border-red-300 dark:text-red-400 dark:border-red-800",
  },
};

function pct(v: number | null): string {
  return v === null ? "—" : `${(v * 100).toFixed(1)}%`;
}

function ms(v: number | null): string {
  return v === null ? "—" : `${Math.round(v)}ms`;
}

export function ModelEconomyVerify() {
  const reduceMotion = useReducedMotion() ?? false;
  const [reportKey, setReportKey] = useState<"open" | "baseline">("open");
  const [sortBy, setSortBy] = useState<ModelEconomySort>("cost");
  const [report, setReport] = useState<ReturnType<typeof parsePublicDiligenceReport>>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const file = REPORTS.find((r) => r.value === reportKey)?.file ?? REPORTS[0].file;
    fetch(`/evidence/diligence/${file}.json`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((json) => {
        if (cancelled) return;
        const parsed = parsePublicDiligenceReport(json);
        if (!parsed) setError("Published report failed schema validation.");
        else setReport(parsed);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the published report.");
      });
    return () => {
      cancelled = true;
    };
  }, [reportKey]);

  const board = useMemo(
    () => (report ? deriveModelEconomyLeaderboard(report, sortBy) : null),
    [report, sortBy],
  );
  const anyDegraded = board?.rows.some((r) => r.status === "provider_degraded") ?? false;

  return (
    <div className="mt-8 space-y-6">
      <SegmentedControl
        id="economy-report"
        label="Report"
        options={REPORTS.map((r) => ({ value: r.value, label: r.label }))}
        value={reportKey}
        onChange={(v) => {
          setError(null);
          setReportKey(v);
        }}
      />

      {error && <p className="text-xs text-amber-800 dark:text-amber-300">{error}</p>}

      {board && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              {
                label: "Controlled exposure",
                value: board.summary.controlledExposureUsd
                  ? formatUsd(board.summary.controlledExposureUsd.total)
                  : "—",
              },
              {
                label: "Specialist cost / case",
                value:
                  board.summary.specialistCostPerCaseUsd !== null
                    ? `$${board.summary.specialistCostPerCaseUsd.toFixed(4)}`
                    : "—",
              },
              {
                label: "Evidence-hash coverage",
                value: pct(board.summary.evidenceHashCoverageRatio),
              },
              {
                label: "Model pricing coverage",
                value:
                  board.summary.costCoverageRatio !== null
                    ? `${pct(board.summary.costCoverageRatio)} · ${board.summary.pricedCalls}/${board.summary.totalCalls} calls`
                    : "—",
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-border/60 bg-card p-3"
              >
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  {kpi.label}
                </p>
                <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>

          <SegmentedControl
            id="economy-sort"
            label="Sort by"
            options={[
              { value: "cost", label: "Cost / correct" },
              { value: "accuracy", label: "Governed accuracy" },
              { value: "latency", label: "Baseline p95 latency" },
            ]}
            value={sortBy}
            onChange={setSortBy}
          />

          <div
            tabIndex={0}
            role="region"
            aria-label="Model economy leaderboard"
            className="space-y-3 overflow-x-auto"
          >
            <AnimatePresence mode="popLayout" initial={false}>
              {board.rows.map((row, i) => {
                const badge = STATUS_BADGE[row.status];
                return (
                  <motion.div
                    key={row.label}
                    layout
                    initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduceMotion ? undefined : { opacity: 0 }}
                    transition={{ duration: MOTION_DURATION.fast, ease: MOTION_EASE.out }}
                    className="rounded-xl border border-border/60 bg-card p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                        #{i + 1}
                      </span>
                      <span className="text-sm font-semibold text-foreground">
                        {row.provider}
                      </span>
                      {row.model && (
                        <span className="font-mono text-xs text-muted-foreground">
                          {row.model}
                        </span>
                      )}
                      <Badge variant="outline" className={badge.className}>
                        {badge.label}
                      </Badge>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div>
                        <p className="text-[11px] text-muted-foreground">Alone → Governed</p>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full origin-left bg-emerald-600 dark:bg-emerald-400"
                            style={{ transform: `scaleX(${row.governedAccuracy ?? 0})` }}
                          />
                        </div>
                        <p className="mt-1 text-xs text-foreground tabular-nums">
                          {pct(row.aloneAccuracy)} → {pct(row.governedAccuracy)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Cost / correct</p>
                        <p className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                          {row.costPerCorrectGovernedDecisionUsd !== null
                            ? `$${row.costPerCorrectGovernedDecisionUsd.toFixed(3)}`
                            : "—"}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Baseline p95</p>
                        <p className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                          {ms(row.aloneP95Ms)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Incorrect → Correct</p>
                        <p className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                          {row.incorrectToCorrect} {row.incorrectToCorrect === 1 ? "flip" : "flips"}
                          {row.correctToIncorrect > 0 && (
                            <span className="ml-1 text-amber-800 dark:text-amber-300">
                              (−{row.correctToIncorrect})
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          {anyDegraded && (
            <p className="text-xs text-muted-foreground">
              A degraded provider reported $0 errored calls and is ranked below priced models
              regardless of sort. See the bounded retry supplement:{" "}
              <Link
                href="/evidence/diligence/supplier-diligence-gemini-baseline-retry-20261203.json"
                className="underline underline-offset-2"
              >
                gemini-baseline-retry
              </Link>
              .
            </p>
          )}

          <details className="rounded-xl border border-border/60 bg-card p-4 text-sm">
            <summary className="cursor-pointer text-sm font-semibold text-foreground">
              Honesty bounds
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
              {board.honestyBounds.map((bound) => (
                <li key={bound}>{bound}</li>
              ))}
            </ul>
            <Link
              href={`/verify?report=${board.reportId}`}
              className="mt-3 inline-block text-xs underline underline-offset-2"
            >
              Inspect case-by-case replay →
            </Link>
          </details>
        </>
      )}
    </div>
  );
}
