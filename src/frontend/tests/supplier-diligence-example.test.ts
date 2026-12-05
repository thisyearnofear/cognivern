import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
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
  it("covers four canonical cases across qwen and groq", () => {
    expect(openModelsReport.id).toBe("supplier-diligence-open-models");
    expect(openModelsReport.cases).toHaveLength(4);
    expect(openModelsReport.models.map((m) => m.label)).toEqual(["qwen", "groq"]);
    expect(openModelsReport.models.every((m) => m.pricingConfigured)).toBe(true);
    expect(openModelsReport.cases.every((c) => c.perModel.length === 2)).toBe(true);
  });

  it("keeps cost, evidence, and fail-closed outcome accounting explicit", () => {
    expect(openModelsReport.summary.run.specialistSpendUsd).toBeCloseTo(0.08);
    expect(openModelsReport.summary.run.modelCostUsd).toBeCloseTo(0.013089675);
    expect(openModelsReport.summary.run.evidence?.evidenceHashCoverageRatio).toBe(1);
    expect(openModelsReport.summary.run.casesRejected).toBe(1);
    expect(openModelsReport.summary.run.casesHeld).toBe(2);
    expect(openModelsReport.summary.run.casesMixed).toBe(1);
    expect(openModelsReport.summary.run.casesProceeded).toBe(0);
  });
});

const siemensDiagnosticReport = parsePublicDiligenceReport(
  JSON.parse(
    readFileSync(
      join(__dirname, "../public/evidence/diligence/supplier-diligence-siemens-diagnostic-20261203.json"),
      "utf8",
    ),
  ),
);
if (!siemensDiagnosticReport) throw new Error("Siemens diagnostic report must parse");

describe("supplier-diligence Siemens diagnostic evidence", () => {
  it("preserves the first fresh diagnostic as a cross-check capability diagnostic", () => {
    expect(siemensDiagnosticReport.cases).toHaveLength(1);
    const siemens = siemensDiagnosticReport.cases[0];
    expect(siemens.id).toBe("registered-clear");
    expect(siemens.evidence.specialistSpendUsd).toBeCloseTo(0.02);
    expect(siemens.evidence.steps).toHaveLength(1);
    expect(siemens.gate?.decision).toBe("hold");
    expect(siemens.gate?.reasons).toContain("source_unavailable_at:payload.cross_check");
  });
});

const siemensFreshChain = JSON.parse(
  readFileSync(
    join(__dirname, "../public/evidence/diligence/siemens-fresh-evidence-chain-20261203.json"),
    "utf8",
  ),
) as {
  schema: string;
  evidenceChain: {
    complete: boolean;
    steps: Array<{ evidenceHash?: string; parentPurchased?: boolean; currentStructuralRiskSignals?: string[] }>;
  };
  costAccounting: { specialistCostUsd: number; modelCostUsd: number; purchases: number };
  decisionReadiness: { releaseEligibility: string; supplierPaymentExecuted: boolean };
  evidenceAuthenticity: { trustLevel: string; artifactHashValidCount: number; artifactCount: number; signaturePresentCount: number };
};

describe("Siemens fresh evidence chain", () => {
  it("records two structurally sufficient fresh specialist purchases for $0.04", () => {
    expect(siemensFreshChain.schema).toBe("cognivern.telegraph.siemens-fresh-evidence-chain.v1");
    expect(siemensFreshChain.evidenceChain.complete).toBe(true);
    expect(siemensFreshChain.evidenceChain.steps).toHaveLength(2);
    expect(siemensFreshChain.evidenceChain.steps.every((step) => step.evidenceHash && step.parentPurchased)).toBe(true);
    expect(siemensFreshChain.evidenceChain.steps.every((step) => step.currentStructuralRiskSignals?.length === 0)).toBe(true);
    expect(siemensFreshChain.costAccounting.specialistCostUsd).toBeCloseTo(0.04);
    expect(siemensFreshChain.costAccounting.modelCostUsd).toBe(0);
    expect(siemensFreshChain.costAccounting.purchases).toBe(2);
  });

  it("states the evidence trust and payment boundaries explicitly", () => {
    expect(siemensFreshChain.decisionReadiness.releaseEligibility).toBe("evidence_complete_not_payment_authorized");
    expect(siemensFreshChain.decisionReadiness.supplierPaymentExecuted).toBe(false);
    expect(siemensFreshChain.evidenceAuthenticity).toMatchObject({
      trustLevel: "unsigned_hash_linked_evidence",
      artifactHashValidCount: 4,
      artifactCount: 4,
      signaturePresentCount: 0,
    });
  });
});


const finalManifest = JSON.parse(
  readFileSync(
    join(__dirname, "../public/evidence/telegraph-s2-final-manifest.json"),
    "utf8",
  ),
) as {
  schema: string;
  commercialUseCaseCoverage: Array<{ sponsorOrEcosystem: string; coverage: string }>;
  artifactIndex: Array<{ path: string; sha256: string }>;
  trustBoundaries: string[];
};

describe("Telegraph Season II final evidence manifest", () => {
  it("has the final schema, coverage matrix, and trust boundaries", () => {
    expect(finalManifest.schema).toBe("cognivern.telegraph-s2-final-evidence-manifest.v1");
    const coverage = new Map(
      finalManifest.commercialUseCaseCoverage.map((row) => [row.sponsorOrEcosystem, row.coverage]),
    );
    expect(coverage.get("Solana")).toBe("covered_testnet_rehearsal");
    expect(coverage.get("Alibaba Cloud / Qwen")).toBe("covered_model_agnostic_commercial_intelligence_evidence");
    expect(coverage.get("Monad x402")).toBe("covered_testnet_paid_assurance_release");
    expect(coverage.get("Virtuals ACP")).toBe("not_claimed");
    expect(finalManifest.trustBoundaries.join(" ")).toContain("testnet/devnet");
    expect(finalManifest.trustBoundaries.join(" ")).toContain("does not authorize or execute");
  });

  it("artifact hashes match the immutable public files", () => {
    expect(finalManifest.artifactIndex.length).toBeGreaterThanOrEqual(8);
    for (const artifact of finalManifest.artifactIndex) {
      const relative = artifact.path.replace(/^\/evidence\//, "../public/evidence/");
      const bytes = readFileSync(join(__dirname, relative));
      expect(createHash("sha256").update(bytes).digest("hex"), artifact.path).toBe(artifact.sha256);
    }
  });
});
