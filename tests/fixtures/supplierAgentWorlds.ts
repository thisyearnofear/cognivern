/**
 * Simulated provider worlds for the supplier agent. Step shapes mirror real
 * compliant-call results; nothing here is live evidence.
 */
import {
  SUPPLIER_DILIGENCE_CASES,
  type StepEvidence,
  type Supplier,
} from '../../src/backend/services/telegraph/supplierAssuranceRunner.js';
import type { CheckExecutor, CheckKind } from '../../src/backend/services/telegraph/agent/types.js';

export type ScreenBehaviour = 'clear' | 'hit' | 'review' | 'unaccepted';
export type ParentBehaviour = 'accepted' | 'not_found' | 'thin' | 'problem' | 'timeout_once' | 'timeout';

export interface World {
  screens: Record<string, ScreenBehaviour>;
  registry: ParentBehaviour;
  vendor: ParentBehaviour;
  /** Registry behaviour when searching a name other than the payee. */
  otherName?: ParentBehaviour;
}

export const supplierOf = (id: string): Supplier =>
  SUPPLIER_DILIGENCE_CASES.cases.find((item) => item.id === id)!.supplier;

const NOT_FOUND = [
  'incomplete_evidence',
  'incomplete_evidence_check:registry_lookup_not_found',
  'incomplete_evidence_field:legal_name',
];

/** An answer that only says the vendor was found: nothing verified, nothing flagged. */
const THIN = [
  'incomplete_evidence',
  'incomplete_evidence_check:entity_status_not_active',
  'incomplete_evidence_check:review_flag_not_clear',
];

export function stubStep(
  step: number,
  screen: ScreenBehaviour,
  parent: ParentBehaviour,
  signals: string[] = NOT_FOUND,
): StepEvidence {
  if (screen !== 'clear') {
    return {
      step,
      verdict: screen === 'unaccepted' ? 'clear' : screen,
      status: screen === 'hit' || screen === 'unaccepted' ? 'denied' : 'held',
      blocked: true,
      reviewRequired: screen === 'review',
      parentPurchased: false,
      settlementStatus: 'not_attempted',
      costUsd: 0.01,
      latencyMs: 900,
    };
  }
  const accepted = parent === 'accepted';
  return {
    step,
    verdict: 'clear',
    status: accepted ? 'approved' : 'held',
    blocked: false,
    reviewRequired: false,
    parentPurchased: accepted,
    parentRiskSignals: accepted ? [] : signals,
    settlementStatus: accepted ? 'settled' : 'held',
    costUsd: 0.02,
    latencyMs: 4200,
  };
}

export function stubExecutor(world: World): CheckExecutor & { calls: string[] } {
  const calls: string[] = [];
  const attempts: Record<CheckKind, number> = { registry: 0, vendor: 0 };
  return {
    calls,
    async check({ kind, searchName, screenProvider, state }) {
      calls.push(`${kind}:${screenProvider}:${searchName}`);
      const step = state.checks.length + 1;
      const otherName = kind === 'registry' && searchName !== state.supplier.name;
      const parent = otherName ? (world.otherName ?? 'not_found') : world[kind];
      attempts[kind] += 1;
      if (parent === 'timeout' || (parent === 'timeout_once' && attempts[kind] === 1)) {
        return { step, parentPurchased: false, latencyMs: 45_000, error: 'provider timed out' };
      }
      // A different legal name can never satisfy identity for this payee.
      const mismatch = otherName && parent === 'accepted';
      return stubStep(
        step,
        world.screens[screenProvider] ?? 'unaccepted',
        mismatch ? 'not_found' : parent === 'timeout_once' ? 'accepted' : parent,
        mismatch
          ? ['incomplete_evidence', 'incomplete_evidence_field:legal_name']
          : parent === 'thin'
            ? THIN
            : parent === 'problem'
              ? ['parent_unverified']
              : NOT_FOUND,
      );
    },
  };
}
