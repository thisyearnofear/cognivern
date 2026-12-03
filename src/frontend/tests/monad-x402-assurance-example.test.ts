import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function artifact(name: string) {
  return JSON.parse(
    readFileSync(join(__dirname, `../public/evidence/diligence/${name}`), "utf8"),
  );
}

const approved = artifact("monad-x402-supplier-payment-assurance-approved.json");
const failClosed = artifact("monad-x402-supplier-payment-assurance.json");

describe("Monad x402 supplier-payment assurance artifacts", () => {
  it("approved artifact proves paid release of a proceed / eligible_not_executed assessment", () => {
    expect(approved.artifactType).toBe("monad_x402_supplier_payment_assurance_approved_testnet");
    expect(approved.payment.success).toBe(true);
    expect(approved.payment.transaction).toMatch(/^0x[a-f0-9]{64}$/);
    expect(approved.payerIsPayee).toBe(false);
    expect(approved.assurance.decision.decision).toBe("proceed");
    expect(approved.assurance.decision.humanApproval.approved).toBe(true);
    expect(approved.assurance.paymentExecution.releaseEligibility).toBe("eligible_not_executed");
    expect(approved.assurance.paymentExecution.supplierPaymentExecuted).toBe(false);
    expect(approved.assurance.evidence.completenessRatio).toBe(1);
    expect(approved.assurance.evidence.lineageComplete).toBe(true);
    expect(approved.assurance.costAccounting.specialistCostCoverageRatio).toBe(1);
  });

  it("fail-closed control remains distinct and does not leak evidence-bundle internals", () => {
    expect(failClosed.assurance.decision.decision).toBe("hold");
    expect(failClosed.assurance.paymentExecution.releaseEligibility).toBe("held_not_executed");
    for (const value of [approved, failClosed]) {
      const serialized = JSON.stringify(value);
      expect(serialized).not.toContain("workspaceId");
      expect(serialized).not.toContain("mandateId");
      expect(serialized).not.toContain('"request":{"bodyHash"');
    }
  });
});
