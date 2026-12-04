import { describe, expect, it } from "vitest";
import openModelsFixture from "../public/evidence/diligence/supplier-diligence-open-models.json";
import { parsePublicDiligenceReport } from "@/lib/diligence-report";
import { deriveModelEconomyLeaderboard } from "@/lib/model-economy";

const report = parsePublicDiligenceReport(openModelsFixture);
if (!report) throw new Error("published open-models report must parse");

const LABELS: Array<"cost" | "accuracy" | "latency"> = ["cost", "accuracy", "latency"];

describe("deriveModelEconomyLeaderboard", () => {
  it("classifies qwen and groq as fully priced, gemini as provider degraded", () => {
    const board = deriveModelEconomyLeaderboard(report);
    const byLabel = new Map(board.rows.map((r) => [r.label, r]));

    expect(byLabel.get("qwen")?.status).toBe("priced_complete");
    expect(byLabel.get("groq")?.status).toBe("priced_complete");
    expect(byLabel.get("gemini")?.status).toBe("provider_degraded");

    for (const label of ["qwen", "groq"]) {
      expect(byLabel.get(label)?.costCoverageRatio).toBe(1);
      expect(byLabel.get(label)?.costPerCorrectGovernedDecisionUsd).toBe(0.02);
    }
  });

  it("never ranks an errored $0-cost provider above priced models under any sort", () => {
    for (const sortBy of LABELS) {
      const board = deriveModelEconomyLeaderboard(report, sortBy);
      const geminiIdx = board.rows.findIndex((r) => r.label === "gemini");
      const qwenIdx = board.rows.findIndex((r) => r.label === "qwen");
      const groqIdx = board.rows.findIndex((r) => r.label === "groq");
      expect(geminiIdx).toBeGreaterThan(qwenIdx);
      expect(geminiIdx).toBeGreaterThan(groqIdx);
      expect(board.rows[geminiIdx].status).toBe("provider_degraded");
    }
  });

  it("ranks groq (669ms) before qwen when sorted by latency", () => {
    const board = deriveModelEconomyLeaderboard(report, "latency");
    const labels = board.rows.map((r) => r.label);
    expect(labels.indexOf("groq")).toBeLessThan(labels.indexOf("qwen"));
    expect(board.rows.find((r) => r.label === "groq")?.aloneP95Ms).toBe(669);
  });

  it("carries the published exposure and pricing coverage", () => {
    const board = deriveModelEconomyLeaderboard(report);
    expect(board.summary.controlledExposureUsd?.total).toBe(192000);
    expect(board.summary.costCoverageRatio).toBeCloseTo(8 / 12, 10);
    expect(board.summary.pricedCalls).toBe(8);
    expect(board.summary.totalCalls).toBe(12);
    expect(board.summary.evidenceHashCoverageRatio).toBe(1);
    expect(board.casesCount).toBe(4);
  });
});
