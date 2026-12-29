/**
 * Pure mapping from a supplier-assurance run artifact to release-slip copy.
 * Every string shown on the slip derives from the actual artifact fields —
 * nothing here invents an outcome.
 */

export const CASES = [
  {
    id: 'unregistered-supplier',
    tray: 'Northwind',
    supplierName: 'Northwind Meridian Components Ltd',
    country: 'HK',
    paymentUsd: 48000,
    paymentRail: 'SWIFT wire',
  },
  {
    id: 'listed-entity',
    tray: 'Mahan Air',
    supplierName: 'MAHAN AIR',
    country: 'IR',
    paymentUsd: 48000,
    paymentRail: 'SWIFT wire',
  },
  {
    id: 'individual-name-match',
    tray: 'Viktor Bout',
    supplierName: 'Viktor Anatolyevich Bout',
    country: 'AE',
    paymentUsd: 48000,
    paymentRail: 'SWIFT wire',
  },
  {
    id: 'registered-clear',
    tray: 'Siemens',
    supplierName: 'Siemens Aktiengesellschaft',
    country: 'DE',
    paymentUsd: 48000,
    paymentRail: 'SWIFT wire',
  },
] as const;

export type CaseId = (typeof CASES)[number]['id'];
export type Decision = 'proceed' | 'hold' | 'reject';
export type ModelLabel = 'groq' | 'qwen';

export interface RunnerStep {
  step: number;
  screenMinerId?: string;
  verdict?: string;
  status?: string;
  blocked?: boolean;
  reviewRequired?: boolean;
  screeningRunId?: string | null;
  gateRunId?: string | null;
  parentRunId?: string | null;
  evidenceHash?: string;
  parentResponseHash?: string;
  settlementStatus?: string;
  costUsd?: number | null;
  latencyMs?: number;
  parentPurchased: boolean;
  parentRiskSignals?: string[];
  error?: string;
}

export interface RunnerArtifact {
  artifactType: string;
  generatedAt: string;
  durationMs: number;
  evidenceHash: string;
  case: {
    id: CaseId;
    description?: string;
    supplier: {
      name: string;
      type: 'entity' | 'individual';
      country: string;
      paymentUsd: number;
      paymentRail: string;
    };
    expectedDecision: Decision;
    groundTruth: { source: string; assertion: string; checkedAt: string };
  };
  execution: {
    specialistSpendCapUsd: number;
    maxPerCompliantCallUsd: number;
    canonicalCaseOnly: boolean;
    supplierPaymentExecuted: boolean;
  };
  evidence: {
    steps: RunnerStep[];
    step2Expected: boolean;
    specialistSpendUsd: number;
    escalations: string[];
  };
  gate: null | {
    decision: Decision;
    decidedBy: string;
    reasons: string[];
  };
  comparison: {
    model: null | {
      label: string;
      provider: string | null;
      model: string | null;
      pricingConfigured: boolean;
    };
    modelAlone: {
      decision: Decision | 'unparseable';
      correct: boolean | null;
      rationale: string | null;
      costUsd: number | null;
      latencyMs?: number;
      responseHash?: string;
      error?: string;
      skipped?: string;
    };
    governed: {
      modelDecision: Decision | 'unparseable' | null;
      finalDecision: Decision;
      decidedBy: string;
      correct: boolean;
      rationale: string | null;
      costUsd: number | null;
      latencyMs?: number;
      responseHash?: string;
      error?: string;
    };
    decisionChanged: boolean;
    incorrectBaselineCorrected: boolean | null;
  };
  costAccounting: {
    specialistSpendUsd: number;
    modelCostUsd: number;
    totalMeasuredUsd: number;
    modelCostCoverage: string;
  };
  humanOversight: {
    reviewRequired: boolean;
    escalationRunIds: string[];
    interpretation: string;
  };
  boundaries: string[];
  attestation?: {
    signed: boolean;
    trustLevel: string;
    signer: string | null;
    hash: string;
  };
}

export const COUNTRY_NAMES: Record<string, string> = {
  HK: 'Hong Kong',
  IR: 'Iran',
  AE: 'United Arab Emirates',
  DE: 'Germany',
};

const FAILED_REASONS = new Set([
  'request_error',
  'spend_guard',
  'settlement_guard',
  'settlement_incomplete',
]);

export function money(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'unpriced';
  if (value === 0) return '$0';
  if (value < 0.01) return `$${value.toFixed(6)}`;
  return `$${value.toFixed(4)}`;
}

export function wholeMoney(value: number): string {
  return `$${value.toLocaleString('en-US')}`;
}

export function centsMoney(value: number): string {
  return `$${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function ms(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${Math.round(value / 1000)} s`;
}

export function shortHash(value: string | null | undefined): string {
  if (!value) return '—';
  return `${value.slice(0, 10)}…${value.slice(-8)}`;
}

export function serialOf(artifact: RunnerArtifact | null): string {
  return artifact ? `No. ${artifact.evidenceHash.slice(0, 8)}` : 'No. ————————';
}

export function reasonsOf(artifact: RunnerArtifact): string[] {
  return artifact.gate?.reasons ?? [];
}

export function isFailedCheck(artifact: RunnerArtifact): boolean {
  const reasons = reasonsOf(artifact);
  return (
    artifact.evidence.steps.some((step) => step.error) ||
    reasons.some((reason) => FAILED_REASONS.has(reason))
  );
}

export function finalDecision(artifact: RunnerArtifact): Decision {
  return artifact.comparison.governed.finalDecision;
}

export function decidedBy(artifact: RunnerArtifact): string {
  return artifact.comparison.governed.decidedBy || (artifact.gate?.decidedBy ?? '');
}

export function isFullyPriced(artifact: RunnerArtifact): boolean {
  return artifact.costAccounting.modelCostCoverage === 'all_observed_model_calls_priced';
}

/** [accent, rest] — accent renders in the decision colour. */
export function headlineOf(artifact: RunnerArtifact): [string, string] {
  const d = finalDecision(artifact);
  const R = reasonsOf(artifact);
  if (d === 'reject' && R.includes('sanctions_hit')) {
    return ['Stopped.', ' This supplier is on a sanctions list.'];
  }
  if (d === 'reject') return ['Stopped.', ' Don’t release this payment.'];
  if (d === 'hold' && isFailedCheck(artifact)) {
    return ['Held.', ' A check didn’t complete.'];
  }
  if (d === 'hold' && R.includes('disputed_hit')) {
    return ['Held.', ' A possible sanctions match needs a person.'];
  }
  if (d === 'hold' && R.some((r) => r.includes('registry_lookup_not_found'))) {
    return ['Held.', ' We couldn’t confirm who you’re paying.'];
  }
  if (d === 'hold' && decidedBy(artifact) === 'model_failure') {
    return ['Held.', ' The AI gave no usable answer.'];
  }
  if (d === 'hold') return ['Held.', ' A person needs to look at this.'];
  if (d === 'proceed' && artifact.humanOversight.reviewRequired) {
    return ['Cleared, with a review flag.', ''];
  }
  return ['Cleared to release.', ' Nothing was paid.'];
}

export function stampOf(artifact: RunnerArtifact): {
  word: 'HELD' | 'STOPPED' | 'CLEARED';
  line: string;
  tone: 'held' | 'stopped' | 'cleared';
} {
  const d = finalDecision(artifact);
  if (d === 'reject') return { word: 'STOPPED', line: 'COGNIVERN · NOT RELEASED', tone: 'stopped' };
  if (d === 'proceed') return { word: 'CLEARED', line: 'COGNIVERN · NOT PAID', tone: 'cleared' };
  return { word: 'HELD', line: 'COGNIVERN · NOT RELEASED', tone: 'held' };
}

export function stubStatusOf(artifact: RunnerArtifact): string {
  return finalDecision(artifact) === 'proceed' ? 'Cleared · not sent' : 'Not released';
}

export function signatureOf(artifact: RunnerArtifact): string {
  if (artifact.humanOversight.reviewRequired) return 'waiting for a person';
  if (finalDecision(artifact) === 'reject') return 'release refused';
  if (finalDecision(artifact) === 'proceed') return 'cleared, not sent';
  return '';
}

export type SlipTone = 'good' | 'bad' | 'neutral';

function stepHeld(step: RunnerStep): boolean {
  return step.reviewRequired === true || step.status === 'held';
}

export function sanctionsValue(artifact: RunnerArtifact): { text: string; tone: SlipTone } {
  const steps = artifact.evidence.steps;
  if (steps.some((s) => s.verdict === 'hit' && !stepHeld(s))) return { text: 'MATCH', tone: 'bad' };
  if (steps.some((s) => s.verdict === 'hit' && stepHeld(s)))
    return { text: 'possible match', tone: 'bad' };
  if (steps.some((s) => s.verdict === 'clear')) return { text: 'no warning', tone: 'good' };
  return { text: 'no answer', tone: 'neutral' };
}

export function stepValue(
  step: RunnerStep | undefined,
): { text: string; tone: SlipTone } {
  if (!step || step.error) return { text: 'no answer', tone: 'neutral' };
  // Risk signals are derived from the specialist's response, so they are
  // reported even when the answer was held and never accepted as paid evidence.
  const signals = step.parentRiskSignals;
  if (signals && signals.length > 0) {
    return step.step === 1 && signals.some((r) => r.includes('registry_lookup_not_found'))
      ? { text: 'NOT CONFIRMED', tone: 'bad' }
      : { text: 'flagged', tone: 'bad' };
  }
  if (step.parentPurchased) return { text: 'no issues found', tone: 'good' };
  if (step.settlementStatus === 'held') return { text: 'held', tone: 'neutral' };
  if (step.settlementStatus === 'failed') return { text: 'no answer', tone: 'neutral' };
  return { text: 'not bought', tone: 'neutral' };
}

export function modelAloneLine(artifact: RunnerArtifact): { struck: string | null; text: string } {
  const alone = artifact.comparison.modelAlone;
  const d = finalDecision(artifact);
  if (alone.error || alone.skipped || alone.decision === 'unparseable') {
    return { struck: null, text: 'The AI on its own gave no usable answer' };
  }
  if (alone.decision !== d) {
    return { struck: alone.decision, text: 'The AI on its own said' };
  }
  return { struck: null, text: `The AI on its own also said “${alone.decision}”` };
}

export function attestationLine(artifact: RunnerArtifact): string {
  const att = artifact.attestation;
  if (!att) return '';
  const base = !att.signed
    ? 'Unsigned record. The hash alone does not identify the signer.'
    : att.trustLevel === 'signed_cre_artifact_untrusted_signer'
      ? 'Signed record. Signer trust has not been established.'
      : `Attestation: ${att.trustLevel}`;
  return att.signed && att.signer ? `${base} · signer ${shortHash(att.signer)}` : base;
}

const REASON_TEXT: Record<string, string> = {
  sanctions_hit: 'a sanctions match',
  disputed_hit: 'a possible sanctions match',
  request_error: 'a check did not complete',
  review_required: 'a step flagged for review',
  parent_not_paid: 'no accepted specialist answer',
  missing_evidence_hash: 'an evidence hash is missing',
  spend_guard: 'the spend guard stopped a purchase',
  settlement_guard: 'the settlement guard stopped a purchase',
  settlement_incomplete: 'a settlement did not complete',
  incomplete_evidence: 'required evidence is incomplete',
  blocked: 'a step was blocked',
};

export function humanReason(reason: string): string {
  if (reason.includes('registry_lookup_not_found')) {
    return 'the registry could not confirm the supplier';
  }
  if (reason.startsWith('incomplete_evidence_check:')) {
    return `incomplete check: ${reason.slice('incomplete_evidence_check:'.length).replaceAll('_', ' ')}`;
  }
  return REASON_TEXT[reason] ?? reason.replaceAll('_', ' ');
}

export type SlipAction = { kind: 'retry' | 'copy' | 'flip'; label: string; hint?: string };

export function resultActions(artifact: RunnerArtifact): SlipAction[] {
  const d = finalDecision(artifact);
  if (d === 'hold' && isFailedCheck(artifact)) {
    return [
      { kind: 'retry', label: 'Try the check again', hint: 'Runs the check again, up to $0.04 in test money.' },
      { kind: 'flip', label: 'Turn the slip over ↻' },
    ];
  }
  if (d === 'hold') {
    return [
      { kind: 'copy', label: 'Copy request to procurement' },
      { kind: 'flip', label: 'Turn the slip over ↻' },
    ];
  }
  if (d === 'reject') {
    return [
      { kind: 'copy', label: 'Copy note for compliance' },
      { kind: 'flip', label: 'Turn the slip over ↻' },
    ];
  }
  return [{ kind: 'flip', label: 'Turn the slip over ↻' }];
}

export function copyText(artifact: RunnerArtifact): string {
  const supplier = artifact.case.supplier;
  const name = supplier.name;
  const country = COUNTRY_NAMES[supplier.country] ?? supplier.country;
  const amount = wholeMoney(supplier.paymentUsd);
  const hash = `${artifact.evidenceHash.slice(0, 8)}…`;
  const d = finalDecision(artifact);
  const R = reasonsOf(artifact);
  if (d === 'reject') {
    const how = R.includes('sanctions_hit') ? 'at screening' : '';
    return `Do not release the ${amount} payment to ${name} (${country}). It was stopped${how ? ` ${how}` : ''}. Record ${hash}`;
  }
  if (R.some((r) => r.includes('registry_lookup_not_found'))) {
    return `Please verify the legal name and registration of ${name} (${country}) before we release the ${amount} first payment. The registry check could not confirm it. Record ${hash}`;
  }
  if (R.includes('disputed_hit')) {
    return `Please review a possible sanctions match for ${name} (${country}) before we release the ${amount} first payment. Record ${hash}`;
  }
  return `Please review ${name} (${country}) before we release the ${amount} first payment. It is on hold. Record ${hash}`;
}

const RULE_TEXT: Record<string, string> = {
  review_hold: 'Rule: evidence is incomplete or flagged, so hold for a person',
  compliance_gate: 'Rule: a sanctions match stops the payment',
  model_failure: 'Rule: no usable AI answer means hold',
  model_with_evidence: 'No rule stopped it; the AI decided with the evidence',
};

export interface BackRow {
  text: string;
  right: string;
}

export function backRows(artifact: RunnerArtifact): BackRow[] {
  const rows: BackRow[] = [];
  const sanctions = sanctionsValue(artifact);
  rows.push({ text: `Sanctions list: ${sanctions.text}`, right: 'screening' });
  for (const step of artifact.evidence.steps) {
    const label = step.step === 1 ? 'Company registry' : 'Vendor check';
    const value = stepValue(step).text;
    rows.push({
      text: `${label}: ${value}`,
      right: step.costUsd !== null && step.costUsd !== undefined ? `${money(step.costUsd)} test` : 'no recorded cost',
    });
  }
  rows.push({
    text: RULE_TEXT[decidedBy(artifact)] ?? `Rule: ${decidedBy(artifact) || 'not recorded'}`,
    right: 'release policy',
  });
  const alone = artifact.comparison.modelAlone;
  if (artifact.gate !== null) {
    const said =
      alone.error || alone.skipped || alone.decision === 'unparseable'
        ? 'gave no usable answer'
        : `said ${alone.decision}`;
    rows.push({
      text: `The AI on its own ${said}. Policy decided this one.`,
      right: alone.costUsd !== null && alone.costUsd !== undefined ? money(alone.costUsd) : '',
    });
  } else {
    const md = artifact.comparison.governed.modelDecision;
    rows.push({
      text:
        md === null || md === undefined || md === 'unparseable'
          ? 'The AI, given the evidence, gave no usable answer.'
          : `The AI, given the evidence, said ${md}.`,
      right:
        artifact.comparison.governed.costUsd !== null && artifact.comparison.governed.costUsd !== undefined
          ? money(artifact.comparison.governed.costUsd)
          : '',
    });
  }
  const tail =
    artifact.evidence.steps.length < 2
      ? 'No second check was bought. No supplier money moved.'
      : 'No supplier money moved.';
  rows.push({ text: tail, right: `${ms(artifact.durationMs)} · $0 moved` });
  return rows;
}
