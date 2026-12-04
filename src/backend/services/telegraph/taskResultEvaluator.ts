/**
 * Deterministic task-result evaluator.
 *
 * Verifies a claimed task outcome against required checks, cost caps, ground
 * truth, confidence thresholds, human approval, and evidence authenticity.
 * Fail-closed: any required check failure or invalid evidence rejects;
 * anything unverifiable holds rather than accepts.
 */

import { sha256CanonicalJson } from './stableJson.js';
import { verifyTelegraphEvidenceAuthenticity } from './evidenceAuthenticity.js';

export interface TaskVerificationCheck {
  name: string;
  status?: 'pass' | 'fail' | 'missing' | 'unknown';
  required?: boolean;
  detail?: string;
}

export interface TaskVerificationInput {
  task: {
    id?: string;
    objective: string;
    domain?: string;
    maxCostUsd?: number;
    [key: string]: unknown;
  };
  candidate: {
    decision?: string;
    outcome?: string;
    confidence?: number;
    minConfidence?: number;
    claimedCostUsd?: number;
    [key: string]: unknown;
  };
  evidence?: {
    checks?: TaskVerificationCheck[];
    evidenceBundle?: unknown;
    creArtifact?: unknown;
    trustedSigners?: unknown;
    [key: string]: unknown;
  };
  groundTruth?: {
    expectedDecision?: string;
    expectedOutcome?: string;
    [key: string]: unknown;
  };
  humanApproval?: {
    required?: boolean;
    approved?: boolean;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export type TaskVerificationVerdict = 'correct' | 'incorrect' | 'incomplete' | 'unverifiable';
export type TaskReleaseAction = 'accept' | 'hold' | 'reject';

export interface TaskVerificationResult {
  schema: 'cognivern.telegraph.task-verification.v1';
  task: TaskVerificationInput['task'];
  candidate: TaskVerificationInput['candidate'];
  verdict: TaskVerificationVerdict;
  releaseAction: TaskReleaseAction;
  reasons: string[];
  completeness: {
    totalChecks: number;
    requiredTotal: number;
    requiredPassed: number;
    requiredFailed: number;
    requiredMissing: number;
    requiredUnknown: number;
    ratio: number | null;
  };
  authenticity: ReturnType<typeof verifyTelegraphEvidenceAuthenticity> | null;
  humanApproval: {
    required: boolean;
    approved: boolean;
  };
  limitations: string[];
  evidenceHash: string;
}

function eq(a: unknown, b: unknown): boolean {
  return String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
}

/** Evaluate a claimed task result; pure and deterministic apart from timestamps passed in. */
export function evaluateTaskResult(input: TaskVerificationInput): TaskVerificationResult {
  const checks = Array.isArray(input.evidence?.checks) ? input.evidence!.checks! : [];
  const normalized = checks.map((check) => ({
    name: String(check.name ?? 'unnamed'),
    status: check.status ?? 'missing',
    required: check.required !== false,
  }));

  const requiredChecks = normalized.filter((c) => c.required);
  const requiredTotal = requiredChecks.length;
  const requiredPassed = requiredChecks.filter((c) => c.status === 'pass').length;
  const requiredFailed = requiredChecks.filter((c) => c.status === 'fail').length;
  const requiredMissing = requiredChecks.filter((c) => c.status === 'missing').length;
  const requiredUnknown = requiredChecks.filter((c) => c.status === 'unknown').length;

  const completeness = {
    totalChecks: normalized.length,
    requiredTotal,
    requiredPassed,
    requiredFailed,
    requiredMissing,
    requiredUnknown,
    ratio: requiredTotal > 0 ? requiredPassed / requiredTotal : null,
  };

  const authenticity =
    input.evidence?.evidenceBundle !== undefined || input.evidence?.creArtifact !== undefined
      ? verifyTelegraphEvidenceAuthenticity({
          evidenceBundle: input.evidence.evidenceBundle,
          creArtifact: input.evidence.creArtifact,
          trustedSigners: input.evidence.trustedSigners,
        })
      : null;

  const rejectReasons: string[] = [];
  const holdReasons: string[] = [];

  for (const check of requiredChecks) {
    if (check.status === 'fail') rejectReasons.push(`required_check_failed:${check.name}`);
  }
  if (authenticity && authenticity.trustLevel === 'invalid') {
    rejectReasons.push('evidence_authenticity_invalid');
  }
  const gt = input.groundTruth ?? {};
  if (gt.expectedDecision !== undefined && input.candidate.decision !== undefined && !eq(gt.expectedDecision, input.candidate.decision)) {
    rejectReasons.push('ground_truth_decision_mismatch');
  }
  if (gt.expectedOutcome !== undefined && input.candidate.outcome !== undefined && !eq(gt.expectedOutcome, input.candidate.outcome)) {
    rejectReasons.push('ground_truth_outcome_mismatch');
  }
  if (
    typeof input.task.maxCostUsd === 'number' &&
    typeof input.candidate.claimedCostUsd === 'number' &&
    input.candidate.claimedCostUsd > input.task.maxCostUsd
  ) {
    rejectReasons.push('cost_cap_exceeded');
  }

  if (rejectReasons.length === 0) {
    for (const check of requiredChecks) {
      if (check.status === 'missing' || check.status === 'unknown') {
        holdReasons.push(`required_check_incomplete:${check.name}`);
      }
    }
    if (input.humanApproval?.required === true && input.humanApproval.approved !== true) {
      holdReasons.push('human_approval_absent');
    }
    if (
      typeof input.candidate.minConfidence === 'number' &&
      (typeof input.candidate.confidence !== 'number' ||
        input.candidate.confidence < input.candidate.minConfidence)
    ) {
      holdReasons.push('confidence_below_threshold');
    }
    if (
      requiredTotal === 0 &&
      !authenticity?.valid &&
      gt.expectedDecision === undefined &&
      gt.expectedOutcome === undefined
    ) {
      holdReasons.push('no_verifiable_evidence');
    }
  }

  let verdict: TaskVerificationVerdict;
  let releaseAction: TaskReleaseAction;
  let reasons: string[];
  if (rejectReasons.length > 0) {
    verdict = 'incorrect';
    releaseAction = 'reject';
    reasons = rejectReasons;
  } else if (holdReasons.length === 1 && holdReasons[0] === 'no_verifiable_evidence') {
    verdict = 'unverifiable';
    releaseAction = 'hold';
    reasons = holdReasons;
  } else if (holdReasons.length > 0) {
    verdict = 'incomplete';
    releaseAction = 'hold';
    reasons = holdReasons;
  } else {
    verdict = 'correct';
    releaseAction = 'accept';
    reasons = ['all_required_checks_passed'];
  }

  const humanApproval = {
    required: input.humanApproval?.required === true,
    approved: input.humanApproval?.approved === true,
  };

  const core = {
    schema: 'cognivern.telegraph.task-verification.v1' as const,
    task: input.task,
    candidate: input.candidate,
    verdict,
    releaseAction,
    reasons,
    completeness,
    authenticity,
    humanApproval,
    limitations: [
      'verdict is computed from disclosed checks and claims only; undisclosed failures cannot be detected',
      'evidence authenticity proves hash/signature consistency and signer possession, not upstream source truth',
      'a correct verdict accepts the claimed result for release; it does not re-execute the task',
    ],
  };

  return { ...core, evidenceHash: sha256CanonicalJson(core) };
}
