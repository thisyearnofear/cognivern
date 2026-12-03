/**
 * Deterministic supplier-payment assurance evaluation.
 *
 * This service verifies the structure, completeness, and internal consistency
 * of caller-supplied diligence evidence. It does not purchase intelligence,
 * authenticate CRE records, verify miner signatures, or execute the supplier
 * payment; those boundaries are part of the artifact.
 */

import { sha256CanonicalJson } from './stableJson.js';
import { payloadRiskSignals, supplierParentRiskSignals } from './SupplierPaymentEvidence.js';

type JsonObject = Record<string, unknown>;
type Decision = 'proceed' | 'hold' | 'reject';
type EvidenceKind = 'screenA' | 'screenB' | 'registry' | 'vendorVerify';

const EVIDENCE_KINDS: EvidenceKind[] = ['screenA', 'screenB', 'registry', 'vendorVerify'];
const REVIEW_SCREEN = new Set(['review', 'unknown']);

export interface AssuranceEvidenceInput {
  verdict?: string;
  status?: string;
  purchased?: boolean;
  minerId?: string;
  intent?: string;
  runId?: string;
  evidenceHash?: string;
  costUsd?: number;
  payload?: unknown;
  checkedAt?: string;
  source?: string;
}

export interface SupplierPaymentAssuranceInput {
  supplier?: {
    name?: string;
    type?: string;
    country?: string;
  };
  payment?: {
    amountUsd?: number;
    rail?: string;
    payee?: string;
  };
  evidence?: Partial<Record<EvidenceKind, AssuranceEvidenceInput | undefined>> & {
    humanApproval?: { approved?: boolean; reference?: string };
  };
}

function record(value: unknown): JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : {};
}

function cleanString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function finiteNumber(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function amountTier(amountUsd: number | null): 'invalid' | 'low' | 'medium' | 'high' {
  if (amountUsd === null || amountUsd <= 0) return 'invalid';
  if (amountUsd >= 10000) return 'high';
  if (amountUsd >= 1000) return 'medium';
  return 'low';
}

function normalizeStep(kind: EvidenceKind, input: AssuranceEvidenceInput | undefined) {
  const step = input ?? {};
  const payloadPresent = step.payload !== undefined && step.payload !== null;
  const genericRiskSignals = payloadPresent ? payloadRiskSignals(step.payload) : [];
  return {
    kind,
    required: true,
    present: Boolean(input),
    verdict: cleanString(step.verdict)?.toLowerCase() ?? null,
    status: cleanString(step.status)?.toLowerCase() ?? null,
    purchased: step.purchased === true,
    minerId: cleanString(step.minerId),
    intent: cleanString(step.intent),
    runId: cleanString(step.runId),
    evidenceHash: cleanString(step.evidenceHash),
    costUsd: finiteNumber(step.costUsd),
    checkedAt: cleanString(step.checkedAt),
    source: cleanString(step.source),
    payloadPresent,
    payload: step.payload,
    payloadHash: payloadPresent ? sha256CanonicalJson(step.payload) : null,
    riskSignals: genericRiskSignals,
  };
}

function stepInsufficient(step: ReturnType<typeof normalizeStep>, supplierName: string): string[] {
  if (!step.present) return ['missing'];
  const reasons: string[] = [];
  if (!step.evidenceHash) reasons.push('missing_evidence_hash');
  if (!step.runId) reasons.push('missing_run_id');

  if (step.kind === 'screenA' || step.kind === 'screenB') {
    if (!step.payloadPresent) reasons.push('payload_not_independently_verifiable');
    if (
      step.payloadPresent &&
      ((typeof step.payload === 'object' && step.payload !== null && !Array.isArray(step.payload) && Object.keys(step.payload).length === 0) ||
        (Array.isArray(step.payload) && step.payload.length === 0) ||
        (typeof step.payload !== 'object' && step.payload !== null))
    ) {
      reasons.push('payload_structurally_empty');
    }
    if (step.verdict !== 'clear') reasons.push('screen_not_clear');
    if (step.status && !['approved', 'settled', 'completed'].includes(step.status)) {
      reasons.push('screen_status_not_terminal_success');
    }
  } else {
    if (step.purchased !== true) reasons.push('parent_not_marked_purchased');
    if (!step.payloadPresent) reasons.push('missing_parent_payload');
    if (!step.minerId) {
      reasons.push('unknown_parent_miner');
    } else if (step.payloadPresent) {
      reasons.push(...supplierParentRiskSignals(step.minerId, step.payload, supplierName));
    }
  }
  return [...new Set([...reasons, ...step.riskSignals])];
}

function hashOrNull(value: unknown): string | null {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value) ? value.toLowerCase() : null;
}

/**
 * Evaluate a supplier-payment decision from explicit evidence. Proceed is
 * deliberately hard: every required evidence leg must be present, carry run
 * and hash lineage, include payload data that can be structurally checked,
 * and satisfy the conservative parent-payload sufficiency rules.
 */
export function evaluateSupplierPaymentAssurance(input: SupplierPaymentAssuranceInput) {
  const supplierInput = record(input.supplier);
  const paymentInput = record(input.payment);
  const supplier = {
    name: cleanString(supplierInput.name),
    type: cleanString(supplierInput.type)?.toLowerCase() ?? null,
    country: cleanString(supplierInput.country),
  };
  const amountUsd = finiteNumber(paymentInput.amountUsd);
  const payment = {
    amountUsd,
    rail: cleanString(paymentInput.rail),
    payee: cleanString(paymentInput.payee),
  };
  const tier = amountTier(amountUsd);
  const steps = EVIDENCE_KINDS.map((kind) => {
    const raw = input.evidence?.[kind] as AssuranceEvidenceInput | undefined;
    return { ...normalizeStep(kind, raw), payload: raw?.payload };
  });
  const stepsWithSufficiency = steps.map((step) => ({
    ...step,
    insufficiency: stepInsufficient(step, supplier.name ?? ''),
  }));

  const missingEvidence = stepsWithSufficiency
    .filter((step) => !step.present)
    .map((step) => step.kind);
  const receivedEvidence = stepsWithSufficiency.filter((step) => step.present).map((step) => step.kind);
  const hitScreens = stepsWithSufficiency.filter(
    (step) => (step.kind === 'screenA' || step.kind === 'screenB') && step.verdict === 'hit',
  );
  const reviewScreens = stepsWithSufficiency.filter(
    (step) =>
      (step.kind === 'screenA' || step.kind === 'screenB') &&
      (REVIEW_SCREEN.has(step.verdict ?? '') || step.status === 'held'),
  );

  const reasons: string[] = [];
  let decision: Decision = 'hold';
  let decidedBy = 'evidence_completeness_gate';

  if (!supplier.name || !supplier.country || !payment.rail || tier === 'invalid') {
    reasons.push('invalid_or_incomplete_supplier_payment_request');
  }

  if (hitScreens.length > 0) {
    decision = 'reject';
    decidedBy = 'compliance_gate';
    reasons.push('sanctions_hit');
  } else if (reasons.length > 0) {
    decision = 'hold';
  } else if (missingEvidence.length > 0) {
    decision = 'hold';
    reasons.push('missing_required_evidence');
  } else if (reviewScreens.length > 0) {
    decision = 'hold';
    reasons.push('compliance_review');
  } else {
    const structuralReasons = stepsWithSufficiency.flatMap((step) =>
      step.insufficiency.map((reason) => `${step.kind}:${reason}`),
    );
    if (structuralReasons.length > 0) {
      decision = 'hold';
      reasons.push(...structuralReasons);
    } else {
      decision = 'proceed';
      decidedBy = 'deterministic_policy_and_evidence_gate';
    }
  }

  const humanApproval = input.evidence?.humanApproval;
  const humanApprovalValid =
    humanApproval?.approved === true && cleanString(humanApproval.reference) !== null;
  const highValueReviewMissing = tier === 'high' && !humanApprovalValid;
  const individualReviewMissing = supplier.type === 'individual' && !humanApprovalValid;
  if (decision === 'proceed' && (highValueReviewMissing || individualReviewMissing)) {
    decision = 'hold';
    decidedBy = 'human_review_gate';
    reasons.push(
      highValueReviewMissing ? 'high_value_payment_requires_human_approval' : 'individual_supplier_requires_human_approval',
    );
  }

  const evidenceCompletenessRatio = receivedEvidence.length / EVIDENCE_KINDS.length;
  const evidenceCosts = stepsWithSufficiency
    .map((step) => step.costUsd)
    .filter((value): value is number => typeof value === 'number');
  const lineageComplete = stepsWithSufficiency.every(
    (step) =>
      !step.present ||
      (hashOrNull(step.evidenceHash ?? '') !== null && step.runId !== null),
  );

  return {
    schema: 'cognivern.supplier-payment-assurance.v1',
    supplier,
    payment: {
      ...payment,
      amountTier: tier,
    },
    decision: {
      decision,
      decidedBy,
      reasons: [...new Set(reasons)],
      humanReviewRequired:
        decision === 'hold' || tier === 'high' || supplier.type === 'individual',
      humanApproval: humanApprovalValid
        ? { approved: true, reference: cleanString(humanApproval?.reference) }
        : { approved: false },
    },
    paymentExecution: {
      supplierPaymentExecuted: false,
      releaseEligibility:
        decision === 'proceed' ? 'eligible_not_executed' : decision === 'hold' ? 'held_not_executed' : 'rejected_not_executed',
      consequence:
        decision === 'proceed'
          ? 'evidence supports release eligibility, but this endpoint did not execute the supplier payment'
          : decision === 'hold'
            ? 'supplier payment is held pending missing evidence or human review'
            : 'supplier payment must not be released under the declared policy',
    },
    evidence: {
      required: EVIDENCE_KINDS,
      received: receivedEvidence,
      missing: missingEvidence,
      completenessRatio: evidenceCompletenessRatio,
      lineageComplete,
      steps: stepsWithSufficiency.map(({ payload: _payload, ...step }) => step),
      authenticityBoundary:
        'payload presence, shape, hashes, and internal consistency are checked; CRE chain authenticity, miner signatures, and upstream source freshness are not independently verified by this endpoint',
    },
    costAccounting: {
      specialistCostUsd: evidenceCosts.length > 0 ? evidenceCosts.reduce((sum, value) => sum + value, 0) : null,
      evidenceSteps: stepsWithSufficiency.filter((step) => step.present).length,
      pricedEvidenceSteps: evidenceCosts.length,
      specialistCostCoverageRatio:
        receivedEvidence.length > 0 ? evidenceCosts.length / receivedEvidence.length : null,
      modelCostUsd: null,
      modelCostCoverage: 'not_applicable_deterministic_evaluation',
    },
    policy: {
      hit: 'reject',
      missing_or_incomplete_evidence: 'hold',
      review_unknown_or_structurally_insufficient_evidence: 'hold',
      clear_complete_evidence: 'eligible_for_release_not_executed',
      high_value_or_individual_supplier: 'human approval required before release eligibility',
    },
  };
}
