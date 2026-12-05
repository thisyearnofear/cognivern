import { describe, expect, it } from "vitest";
import openModelsFixture from "../public/evidence/diligence/supplier-diligence-open-models.json";
import { parsePublicDiligenceReport } from "@/lib/diligence-report";
import { deriveModelEconomyLeaderboard } from "@/lib/model-economy";

const report = parsePublicDiligenceReport(openModelsFixture);
if (!report) throw new Error("published open-models report must parse");

const LABELS: Array<"cost" | "accuracy" | "latency"> = ["cost", "accuracy", "latency"];

describe("deriveModelEconomyLeaderboard", () => {
  it("classifies qwen and groq as fully priced", () => {
    const board = deriveModelEconomyLeaderboard(report);
    const byLabel = new Map(board.rows.map((r) => [r.label, r]));

    expect(byLabel.get("qwen")?.status).toBe("priced_complete");
    expect(byLabel.get("groq")?.status).toBe("priced_complete");

    for (const label of ["qwen", "groq"]) {
      expect(byLabel.get(label)?.costCoverageRatio).toBe(1);
      expect(byLabel.get(label)?.costPerCorrectGovernedDecisionUsd).toBeGreaterThan(0);
    }
  });

  it("ranks groq ahead of qwen by cost and accuracy", () => {
    for (const sortBy of LABELS) {
      const board = deriveModelEconomyLeaderboard(report, sortBy);
      expect(board.rows.map((r) => r.label)).toEqual(["groq", "qwen"]);
      expect(board.rows.every((r) => r.status === "priced_complete")).toBe(true);
    }
  });

  it("ranks groq (669ms) before qwen when sorted by latency", () => {
    const board = deriveModelEconomyLeaderboard(report, "latency");
    const labels = board.rows.map((r) => r.label);
    expect(labels.indexOf("groq")).toBeLessThan(labels.indexOf("qwen"));
    expect(board.rows.find((r) => r.label === "groq")?.aloneP95Ms).toBe(792);
  });

  it("carries the published exposure and pricing coverage", () => {
    const board = deriveModelEconomyLeaderboard(report);
    expect(board.summary.controlledExposureUsd?.total).toBe(192000);
    expect(board.summary.costCoverageRatio).toBe(1);
    expect(board.summary.pricedCalls).toBe(10);
    expect(board.summary.totalCalls).toBe(10);
    expect(board.summary.evidenceHashCoverageRatio).toBe(1);
    expect(board.casesCount).toBe(4);
  });
});
