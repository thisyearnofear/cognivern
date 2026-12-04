import type { PublicDiligenceReport } from "@/lib/diligence-report";

/**
 * Cost-Per-Verified-Answer leaderboard derivation over a published
 * diligence report. Pure: same report + sort → same row order.
 *
 * Ranking honesty: an errored ($0-cost) provider can never rank above a
 * fully priced model — status tier is always the primary sort key.
 */

export type ModelEconomyStatus =
  | "priced_complete"
  | "partial_pricing"
  | "provider_degraded";

export type ModelEconomySort = "cost" | "accuracy" | "latency";

export interface ModelEconomyRow {
  label: string;
  provider: string;
  model: string | null;
  casesRun: number;
  aloneCorrect: number;
  governedCorrect: number;
  aloneErrored: number;
  aloneAccuracy: number | null;
  governedAccuracy: number | null;
  incorrectToCorrect: number;
  correctToIncorrect: number;
  aloneP95Ms: number | null;
  governedP95Ms: number | null;
  specialistCostPerCaseUsd: number | null;
  estimatedCostPerGovernedDecisionUsd: number | null;
  costPerCorrectGovernedDecisionUsd: number | null;
  costCoverageRatio: number | null;
  status: ModelEconomyStatus;
}

const STATUS_TIER: Record<ModelEconomyStatus, number> = {
  priced_complete: 0,
  partial_pricing: 1,
  provider_degraded: 2,
};

function cmpNullable(a: number | null, b: number | null, dir: 1 | -1): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return (a - b) * dir;
}

export function deriveModelEconomyLeaderboard(
  report: PublicDiligenceReport,
  sortBy: ModelEconomySort = "cost",
) {
  const modelMeta = new Map(report.models.map((m) => [m.label, m]));

  const rows: ModelEconomyRow[] = report.summary.perModel.map((m) => {
    const aloneErrored = m.aloneErroredOrUnparseable ?? 0;
    const status: ModelEconomyStatus =
      aloneErrored > 0
        ? "provider_degraded"
        : m.costAccounting?.total.coverageRatio === 1
          ? "priced_complete"
          : "partial_pricing";

    const evaluable = m.casesRun - aloneErrored;
    return {
      label: m.label,
      provider: modelMeta.get(m.label)?.provider ?? m.label,
      model: modelMeta.get(m.label)?.model ?? null,
      casesRun: m.casesRun,
      aloneCorrect: m.aloneCorrect,
      governedCorrect: m.governedCorrect,
      aloneErrored,
      aloneAccuracy: evaluable > 0 ? m.aloneCorrect / evaluable : null,
      governedAccuracy: m.casesRun > 0 ? m.governedCorrect / m.casesRun : null,
      incorrectToCorrect: m.incorrectToCorrect ?? 0,
      correctToIncorrect: m.correctToIncorrect ?? 0,
      aloneP95Ms: m.latencyMs?.aloneP95 ?? null,
      governedP95Ms: m.latencyMs?.governedP95 ?? null,
      specialistCostPerCaseUsd:
        m.unitEconomics?.specialistCostPerCaseUsd ?? null,
      estimatedCostPerGovernedDecisionUsd:
        m.unitEconomics?.estimatedCostPerGovernedDecisionUsd ?? null,
      costPerCorrectGovernedDecisionUsd:
        m.unitEconomics?.costPerCorrectGovernedDecisionUsd ?? null,
      costCoverageRatio: m.costAccounting?.total.coverageRatio ?? null,
      status,
    };
  });

  rows.sort((a, b) => {
    const tier = STATUS_TIER[a.status] - STATUS_TIER[b.status];
    if (tier !== 0) return tier;
    if (sortBy === "cost") {
      return (
        cmpNullable(
          a.costPerCorrectGovernedDecisionUsd,
          b.costPerCorrectGovernedDecisionUsd,
          1,
        ) ||
        cmpNullable(a.governedAccuracy, b.governedAccuracy, -1) ||
        cmpNullable(a.aloneP95Ms, b.aloneP95Ms, 1)
      );
    }
    if (sortBy === "accuracy") {
      return (
        cmpNullable(a.governedAccuracy, b.governedAccuracy, -1) ||
        cmpNullable(a.aloneAccuracy, b.aloneAccuracy, -1) ||
        cmpNullable(
          a.costPerCorrectGovernedDecisionUsd,
          b.costPerCorrectGovernedDecisionUsd,
          1,
        )
      );
    }
    return (
      cmpNullable(a.aloneP95Ms, b.aloneP95Ms, 1) ||
      cmpNullable(
        a.costPerCorrectGovernedDecisionUsd,
        b.costPerCorrectGovernedDecisionUsd,
        1,
      )
    );
  });

  const run = report.summary.run;
  return {
    reportId: report.id,
    generatedAt: report.generatedAt,
    network: report.network,
    casesCount: report.cases.length,
    rows,
    summary: {
      controlledExposureUsd: run.paymentExposureUsd ?? null,
      specialistSpendUsd: run.specialistSpendUsd,
      modelCostUsd: run.modelCostUsd ?? null,
      measuredCostUsd: run.measuredCostUsd ?? null,
      specialistCostPerCaseUsd: run.specialistCostPerCaseUsd ?? null,
      evidenceHashCoverageRatio: run.evidence?.evidenceHashCoverageRatio ?? null,
      costCoverageRatio: run.costAccounting?.coverageRatio ?? null,
      pricedCalls: run.costAccounting?.pricedCalls ?? null,
      totalCalls: run.costAccounting?.calls ?? null,
    },
    honestyBounds: report.honestyBounds,
  };
}
