import { describe, expect, it } from 'vitest';
import { evaluateSupplierPaymentAssurance } from '@backend/services/telegraph/supplierPaymentAssurance.js';

const supplier = {
  name: 'Siemens Aktiengesellschaft',
  type: 'entity',
  country: 'DE',
};

function screenEvidence(verdict = 'clear') {
  return {
    verdict,
    status: 'approved',
    minerId: '7310099',
    intent: 'SANCTIONS_SCREENING_MATCH',
    runId: `screen-${verdict}`,
    evidenceHash: 'a'.repeat(64),
    costUsd: 0.01,
    payload: { outcome: 'ok' },
  };
}

function registryEvidence() {
  return {
    purchased: true,
    minerId: '7393',
    intent: 'CORPORATE_REGISTRY_LOOKUP',
    runId: 'registry-1',
    evidenceHash: 'b'.repeat(64),
    costUsd: 0.01,
    payload: {
      legal_name: supplier.name,
      entity_status: 'active',
      found: true,
    },
  };
}

function vendorEvidence() {
  return {
    purchased: true,
    minerId: '7310099',
    intent: 'VENDOR_VERIFY',
    runId: 'vendor-1',
    evidenceHash: 'c'.repeat(64),
    costUsd: 0.01,
    payload: {
      outcome: 'ok',
      verdict: 'verified',
      registered_name: supplier.name,
      as_of: '2026-11-23T00:00:00Z',
      flags: [],
      checks: [
        { check: 'GLEIF identity', status: 'found', detail: 'exact legal name, status Active' },
        {
          check: 'sanctions screen',
          status: 'no_match',
          detail: 'No match in the OFAC SDN or UN consolidated lists',
        },
      ],
    },
  };
}


function attestedBundle(input: {
  parentMiner: string;
  parentIntent: string;
  screenMiner: string;
  parentRun: string;
  screenRun: string;
  evidenceHash: string;
}) {
  return {
    schema: 'cognivern.telegraph.compliant-call-evidence.v1',
    evidenceHash: input.evidenceHash,
    request: {
      intendedCall: { minerId: input.parentMiner, intent: input.parentIntent },
    },
    screening: {
      status: 'completed',
      verdict: 'clear',
      runId: input.screenRun,
      minerId: input.screenMiner,
    },
    gate: { decision: 'allow' },
    settlement: {
      status: 'settled',
      paid: true,
      runId: input.parentRun,
      minerId: input.parentMiner,
      intent: input.parentIntent,
    },
  };
}

function attestedEvidence() {
  const registryBundle = attestedBundle({
    parentMiner: '7393',
    parentIntent: 'CORPORATE_REGISTRY_LOOKUP',
    screenMiner: '7310099',
    parentRun: 'registry-parent-run',
    screenRun: 'screen-a-run',
    evidenceHash: 'd'.repeat(64),
  });
  const vendorBundle = attestedBundle({
    parentMiner: '7310099',
    parentIntent: 'VENDOR_VERIFY',
    screenMiner: '710637',
    parentRun: 'vendor-parent-run',
    screenRun: 'screen-b-run',
    evidenceHash: 'e'.repeat(64),
  });
  return {
    screenA: {
      verdict: 'clear',
      status: 'completed',
      minerId: '7310099',
      intent: 'SANCTIONS_SCREENING_MATCH',
      runId: 'screen-a-run',
      evidenceHash: 'd'.repeat(64),
      costUsd: 0.01,
      attestation: { evidenceBundle: registryBundle },
    },
    screenB: {
      verdict: 'clear',
      status: 'completed',
      minerId: '710637',
      intent: 'SANCTIONS_SCREENING_MATCH',
      runId: 'screen-b-run',
      evidenceHash: 'e'.repeat(64),
      costUsd: 0.01,
      attestation: { evidenceBundle: vendorBundle },
    },
    registry: {
      purchased: true,
      minerId: '7393',
      intent: 'CORPORATE_REGISTRY_LOOKUP',
      runId: 'registry-parent-run',
      evidenceHash: 'd'.repeat(64),
      costUsd: 0.01,
      attestation: { evidenceBundle: registryBundle },
    },
    vendorVerify: {
      purchased: true,
      minerId: '7310099',
      intent: 'VENDOR_VERIFY',
      runId: 'vendor-parent-run',
      evidenceHash: 'e'.repeat(64),
      costUsd: 0.01,
      attestation: { evidenceBundle: vendorBundle },
    },
  };
}

function completeEvidence() {
  return {
    screenA: screenEvidence(),
    screenB: screenEvidence(),
    registry: registryEvidence(),
    vendorVerify: vendorEvidence(),
  };
}

describe('evaluateSupplierPaymentAssurance', () => {
  it('fails closed when required evidence is absent', () => {
    const result = evaluateSupplierPaymentAssurance({
      supplier,
      payment: { amountUsd: 500, rail: 'SEPA credit transfer' },
    });
    expect(result.decision).toMatchObject({
      decision: 'hold',
      decidedBy: 'evidence_completeness_gate',
    });
    expect(result.decision.reasons).toContain('missing_required_evidence');
    expect(result.evidence.completenessRatio).toBe(0);
    expect(result.paymentExecution.releaseEligibility).toBe('held_not_executed');
  });

  it('rejects when either sanctions screen reports a hit', () => {
    const result = evaluateSupplierPaymentAssurance({
      supplier,
      payment: { amountUsd: 500, rail: 'SEPA credit transfer' },
      evidence: { ...completeEvidence(), screenB: screenEvidence('hit') },
    });
    expect(result.decision).toMatchObject({
      decision: 'reject',
      decidedBy: 'compliance_gate',
    });
    expect(result.decision.reasons).toContain('sanctions_hit');
    expect(result.paymentExecution.releaseEligibility).toBe('rejected_not_executed');
  });

  it('permits release eligibility only for complete structurally sufficient evidence', () => {
    const result = evaluateSupplierPaymentAssurance({
      supplier,
      payment: { amountUsd: 500, rail: 'SEPA credit transfer' },
      evidence: completeEvidence(),
    });
    expect(result.decision).toMatchObject({
      decision: 'proceed',
      decidedBy: 'deterministic_policy_and_evidence_gate',
      reasons: [],
    });
    expect(result.evidence.completenessRatio).toBe(1);
    expect(result.evidence.lineageComplete).toBe(true);
    expect(result.paymentExecution).toMatchObject({
      supplierPaymentExecuted: false,
      releaseEligibility: 'eligible_not_executed',
    });
    expect(result.costAccounting.specialistCostUsd).toBeCloseTo(0.04);
  });

  it('requires human approval for high-value payments even when evidence is complete', () => {
    const result = evaluateSupplierPaymentAssurance({
      supplier,
      payment: { amountUsd: 48000, rail: 'SEPA credit transfer' },
      evidence: completeEvidence(),
    });
    expect(result.decision).toMatchObject({
      decision: 'hold',
      decidedBy: 'human_review_gate',
    });
    expect(result.decision.reasons).toContain('high_value_payment_requires_human_approval');
  });



  it('accepts complete attested compliant-call evidence without raw parent payloads', () => {
    const result = evaluateSupplierPaymentAssurance({
      supplier,
      payment: { amountUsd: 500, rail: 'SEPA credit transfer' },
      evidence: attestedEvidence(),
    });
    expect(result.decision).toMatchObject({
      decision: 'proceed',
      decidedBy: 'deterministic_policy_and_evidence_gate',
    });
    expect(result.evidence.steps.every((step) => step.verificationMode === 'attestation_shape')).toBe(true);
    expect(result.evidence.authenticity).toMatchObject({
      trustLevel: 'caller_supplied_shape_only',
      independentlyAuthenticated: false,
    });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('workspaceId');
    expect(serialized).not.toContain('"request":{"intendedCall"');
    expect(serialized).not.toContain('"settlement":{"status"');
  });

  it('does not treat approval without a review reference as human approval', () => {
    const result = evaluateSupplierPaymentAssurance({
      supplier,
      payment: { amountUsd: 48000, rail: 'SEPA credit transfer' },
      evidence: { ...completeEvidence(), humanApproval: { approved: true } },
    });
    expect(result.decision.decision).toBe('hold');
    expect(result.decision.humanApproval).toEqual({ approved: false });
  });

  it('accepts a referenced human approval for a high-value payment', () => {
    const result = evaluateSupplierPaymentAssurance({
      supplier,
      payment: { amountUsd: 48000, rail: 'SEPA credit transfer' },
      evidence: {
        ...completeEvidence(),
        humanApproval: { approved: true, reference: 'approval-inbox:run-1' },
      },
    });
    expect(result.decision.decision).toBe('proceed');
    expect(result.decision.humanApproval).toEqual({
      approved: true,
      reference: 'approval-inbox:run-1',
    });
  });

  it('does not leak raw parent payloads and exposes payload hashes instead', () => {
    const result = evaluateSupplierPaymentAssurance({
      supplier,
      payment: { amountUsd: 500, rail: 'SEPA credit transfer' },
      evidence: completeEvidence(),
    });
    const registry = result.evidence.steps.find((step) => step.kind === 'registry');
    expect(registry?.payloadPresent).toBe(true);
    expect(registry?.payloadHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(result)).not.toContain('exact legal name, status Active');
  });
});
