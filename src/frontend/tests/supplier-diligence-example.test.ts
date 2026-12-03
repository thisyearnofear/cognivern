import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parsePublicDiligenceReport } from "@/lib/diligence-report";

/**
 * Guards the final worked example linked from /telegraph. November 30
 * deliberately replaced the earlier four-case iteration with the final
 * policy-complete one-case artifact; the older multi-case file remains only
 * as supplier-diligence-20261124.json. Do not overwrite this final artifact
 * when adding commercial reports — publish new evidence under a new id.
 */
const publicReport = parsePublicDiligenceReport(
  JSON.parse(
    readFileSync(
      join(__dirname, "../public/evidence/diligence/supplier-diligence.json"),
      "utf8",
    ),
  ),
);
if (!publicReport) throw new Error("public supplier-diligence report must parse");

describe("supplier-diligence final worked example", () => {
  it("is the registered-clear Siemens case with two purchased evidence steps", () => {
    expect(publicReport.cases).toHaveLength(1);
    const siemens = publicReport.cases[0];
    expect(siemens.id).toBe("registered-clear");
    expect(siemens.supplier.name).toBe("Siemens Aktiengesellschaft");
    expect(siemens.expectedDecision).toBe("proceed");
    expect(siemens.evidence.steps).toHaveLength(2);
    expect(siemens.evidence.specialistSpendUsd).toBeCloseTo(0.04);
    expect(siemens.evidence.steps.every((step) => step.evidenceHash)).toBe(true);
  });

  it("qwen alone held; governed evidence produced the correct proceed decision", () => {
    const siemens = publicReport.cases[0];
    const qwen = siemens.perModel.find((m) => m.label === "qwen");
    expect(qwen).toBeDefined();
    expect(qwen!.alone?.decision).toBe("hold");
    expect(qwen!.alone?.correct).toBe(false);
    expect(qwen!.governed?.finalDecision).toBe("proceed");
    expect(qwen!.governed?.correct).toBe(true);
    expect(qwen!.governed?.decidedBy).toBe("model");
    expect(qwen!.decisionChanged).toBe(true);
  });

  it("all three governed model rows proceed on the final artifact", () => {
    const siemens = publicReport.cases[0];
    for (const label of ["qwen", "gemini", "groq"]) {
      const row = siemens.perModel.find((m) => m.label === label);
      expect(row, label).toBeDefined();
      expect(row!.governed?.finalDecision).toBe("proceed");
      expect(row!.governed?.correct).toBe(true);
    }
  });
});


const openModelsReport = parsePublicDiligenceReport(
  JSON.parse(
    readFileSync(
      join(__dirname, "../public/evidence/diligence/supplier-diligence-open-models.json"),
      "utf8",
    ),
  ),
);
if (!openModelsReport) throw new Error("public supplier-diligence-open-models report must parse");

describe("supplier-diligence open-models evidence", () => {
  it("covers four canonical cases across qwen, gemini, and groq", () => {
    expect(openModelsReport.id).toBe("supplier-diligence-open-models");
    expect(openModelsReport.cases).toHaveLength(4);
    expect(openModelsReport.models.map((m) => m.label)).toEqual(["qwen", "gemini", "groq"]);
    expect(openModelsReport.models.every((m) => m.pricingConfigured)).toBe(true);
    expect(openModelsReport.cases.every((c) => c.perModel.length === 3)).toBe(true);
  });

  it("keeps cost, evidence, and fail-closed outcome accounting explicit", () => {
    expect(openModelsReport.summary.run.specialistSpendUsd).toBeCloseTo(0.06);
    expect(openModelsReport.summary.run.modelCostUsd).toBeCloseTo(0.00473625);
    expect(openModelsReport.summary.run.evidence?.evidenceHashCoverageRatio).toBe(1);
    expect(openModelsReport.summary.run.casesRejected).toBe(1);
    expect(openModelsReport.summary.run.casesHeld).toBe(3);
    expect(openModelsReport.summary.run.casesProceeded).toBe(0);
  });
});
