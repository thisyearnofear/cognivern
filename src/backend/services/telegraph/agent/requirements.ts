/**
 * Release policy for the supplier agent. Pure and deterministic: the planner
 * chooses what to check, and only this module says whether a payment is cleared.
 * A held, blocked or failed answer never satisfies a requirement.
 */
import type { Decision, StepEvidence } from '../supplierAssuranceRunner.js';
import type {
  CheckKind,
  CheckRecord,
  CheckSummary,
  PolicyDecision,
  RequirementId,
  Requirements,
  RequirementState,
  ScreenOutcome,
} from './types.js';

const SIGNAL_CODE = /^[a-z_]+(:[a-zA-Z_.]+)?$/;

export function screenOutcome(step: StepEvidence): ScreenOutcome {
  if (step.error) return 'unaccepted';
  const held = step.reviewRequired === true || step.status === 'held';
  if (step.verdict === 'hit') return held ? 'review' : 'hit';
  if (step.verdict === 'review') return 'review';
  // A blocked step means the screen itself was not accepted, so nothing was bought behind it.
  return step.verdict === 'clear' && step.blocked !== true ? 'clear' : 'unaccepted';
}

/** The specialist returned an answer, whether or not it was accepted. */
export function answered(step: StepEvidence): boolean {
  return step.parentRiskSignals !== undefined;
}

export function accepted(step: StepEvidence): boolean {
  return !step.error && step.parentPurchased === true && step.parentRiskSignals?.length === 0;
}

function evidenceState(checks: CheckRecord[], kind: CheckKind): RequirementState {
  const ofKind = checks.filter((check) => check.kind === kind);
  if (ofKind.some((check) => accepted(check.step))) return 'met';
  const latest = ofKind.at(-1);
  return latest && answered(latest.step) ? 'failed' : 'open';
}

export function sanctionsState(checks: CheckRecord[]): RequirementState {
  const outcomes = checks.map((check) => screenOutcome(check.step));
  if (outcomes.includes('hit') || outcomes.includes('review')) return 'failed';
  const clearProviders = new Set(
    checks.filter((check) => screenOutcome(check.step) === 'clear').map((c) => c.screenProvider),
  );
  return clearProviders.size >= 2 ? 'met' : 'open';
}

export function requirementsOf(checks: CheckRecord[]): Requirements {
  return {
    sanctions_clear: sanctionsState(checks),
    legal_identity: evidenceState(checks, 'registry'),
    vendor_verified: evidenceState(checks, 'vendor'),
  };
}

export function hasSanctionsHit(checks: CheckRecord[]): boolean {
  return checks.some((check) => screenOutcome(check.step) === 'hit');
}

/** The model's recommendation may only make the outcome more cautious. */
export function decide(checks: CheckRecord[], recommendation?: Decision): PolicyDecision {
  const requirements = requirementsOf(checks);
  const missing = (Object.keys(requirements) as RequirementId[]).filter(
    (id) => requirements[id] !== 'met',
  );
  if (hasSanctionsHit(checks)) return { decision: 'reject', decidedBy: 'compliance_gate', missing };
  if (missing.length > 0) return { decision: 'hold', decidedBy: 'requirements_open', missing };
  if (recommendation && recommendation !== 'proceed') {
    return { decision: 'hold', decidedBy: 'agent_caution', missing };
  }
  return { decision: 'proceed', decidedBy: 'requirements_met', missing };
}

export function summarize(check: CheckRecord): CheckSummary {
  return {
    id: check.id,
    kind: check.kind,
    searchName: check.searchName,
    screenProvider: check.screenProvider,
    screen: screenOutcome(check.step),
    answered: answered(check.step),
    accepted: accepted(check.step),
    // Only code-shaped signals: provider prose must never reach the planner or the screen.
    signals: (check.step.parentRiskSignals ?? []).filter((signal) => SIGNAL_CODE.test(signal)),
    costUsd: check.step.costUsd ?? null,
  };
}
