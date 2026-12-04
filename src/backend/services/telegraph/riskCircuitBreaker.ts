/**
 * Continuous risk-triggered spend circuit breaker.
 *
 * Separates verified incidents (auto-hold), cleared false alarms (zero
 * downtime), and unverified critical alerts (fail-closed precautionary
 * hold). The evaluation is deterministic: the same event + Telegraph signal
 * always produces the same action, so callers can audit exactly why a
 * policy was or was not held.
 */

import { sha256CanonicalJson } from './stableJson.js';

export type RiskEventType =
  | 'exploit'
  | 'depeg'
  | 'sanction'
  | 'vulnerability'
  | 'regulatory';
export type RiskSeverity = 'low' | 'medium' | 'high' | 'critical';
export type TelegraphSignalVerdict =
  | 'confirmed'
  | 'clear'
  | 'unconfirmed'
  | 'unknown';
export type CircuitBreakerAction =
  | 'auto_hold'
  | 'hold_precautionary'
  | 'review_only'
  | 'no_hold_cleared'
  | 'monitor_only';

export interface RiskCircuitBreakerInput {
  event: {
    id?: string;
    type: RiskEventType;
    title: string;
    summary?: string;
    severity: RiskSeverity;
    affectedProtocols?: string[];
    affectedTokens?: string[];
    timestamp?: string;
    [key: string]: unknown;
  };
  signal?: {
    minerId?: string;
    intent?: string;
    verdict: TelegraphSignalVerdict;
    confidence?: number;
    minConfidence?: number;
    costUsd?: number;
    runId?: string;
    evidenceHash?: string;
    [key: string]: unknown;
  };
  matchedPolicies?: Array<{ policyId: string; policyName: string }>;
  [key: string]: unknown;
}

export interface RiskCircuitBreakerResult {
  schema: 'cognivern.telegraph.risk-circuit-breaker.v1';
  event: RiskCircuitBreakerInput['event'];
  signal: {
    verdict: TelegraphSignalVerdict | null;
    confidence: number | null;
    confidenceMet: boolean;
    confirmed: boolean;
    cleared: boolean;
  };
  action: CircuitBreakerAction;
  shouldHoldPolicies: boolean;
  humanReviewRequired: boolean;
  reasons: string[];
  matchedPolicies: Array<{ policyId: string; policyName: string }>;
  releaseWorkflow: {
    endpoint: 'POST /api/webhooks/holds/:policyId/release';
    requiresOperatorIdentity: true;
  };
  limitations: string[];
  evidenceHash: string;
}

export const RISK_CIRCUIT_BREAKER_MIN_CONFIDENCE = 0.65;

/** Evaluate a risk event plus optional verified Telegraph signal into a hold decision. */
export function evaluateRiskCircuitBreaker(
  input: RiskCircuitBreakerInput,
): RiskCircuitBreakerResult {
  const severity = input.event.severity;
  const minConfidence = input.signal?.minConfidence ?? RISK_CIRCUIT_BREAKER_MIN_CONFIDENCE;
  const confidenceMet = input.signal
    ? typeof input.signal.confidence === 'number' &&
      input.signal.confidence >= minConfidence
    : false;
  const signalConfirmed = input.signal?.verdict === 'confirmed' && confidenceMet;
  const signalCleared = input.signal?.verdict === 'clear' && confidenceMet;

  let action: CircuitBreakerAction;
  let shouldHoldPolicies: boolean;
  let humanReviewRequired: boolean;
  let reasons: string[];

  if (signalCleared && severity !== 'critical') {
    action = 'no_hold_cleared';
    shouldHoldPolicies = false;
    humanReviewRequired = false;
    reasons = ['telegraph_signal_cleared_false_alarm'];
  } else if (signalCleared) {
    action = 'review_only';
    shouldHoldPolicies = false;
    humanReviewRequired = true;
    reasons = ['critical_event_cleared_by_signal_review_recommended'];
  } else if (
    signalConfirmed &&
    (severity === 'critical' || severity === 'high' || severity === 'medium')
  ) {
    action = 'auto_hold';
    shouldHoldPolicies = true;
    humanReviewRequired = true;
    reasons = ['telegraph_signal_confirmed_incident'];
  } else if (severity === 'critical' || (severity === 'high' && !input.signal)) {
    action = 'hold_precautionary';
    shouldHoldPolicies = true;
    humanReviewRequired = true;
    reasons = [
      input.signal
        ? 'critical_event_unverified_fail_closed'
        : 'high_severity_no_verification_fail_closed',
    ];
  } else if (severity === 'high' || severity === 'medium') {
    action = 'review_only';
    shouldHoldPolicies = false;
    humanReviewRequired = true;
    reasons = ['unconfirmed_signal_routed_to_operator'];
  } else {
    action = 'monitor_only';
    shouldHoldPolicies = false;
    humanReviewRequired = false;
    reasons = ['low_severity_monitor_only'];
  }

  const core = {
    schema: 'cognivern.telegraph.risk-circuit-breaker.v1' as const,
    event: input.event,
    signal: {
      verdict: input.signal?.verdict ?? null,
      confidence: typeof input.signal?.confidence === 'number' ? input.signal.confidence : null,
      confidenceMet,
      confirmed: signalConfirmed,
      cleared: signalCleared,
    },
    action,
    shouldHoldPolicies,
    humanReviewRequired,
    reasons,
    matchedPolicies: Array.isArray(input.matchedPolicies) ? input.matchedPolicies : [],
    releaseWorkflow: {
      endpoint: 'POST /api/webhooks/holds/:policyId/release' as const,
      requiresOperatorIdentity: true as const,
    },
    limitations: [
      'the action is computed from the disclosed event, signal, and policies only; undisclosed exposure cannot be evaluated',
      'a confirmed signal holds matching spend policies until an operator releases them; it never moves funds itself',
      'a cleared signal prevents false-alarm downtime for the disclosed policies only',
    ],
  };

  return { ...core, evidenceHash: sha256CanonicalJson(core) };
}
