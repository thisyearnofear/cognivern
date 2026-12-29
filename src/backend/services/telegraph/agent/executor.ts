/**
 * Runs one paid check through the existing governed compliant-call path. The
 * sanctions screen is always on the payee, whatever name the registry searches.
 */
import {
  SUPPLIER_DILIGENCE_CASES,
  compliantCallBody,
  fillParams,
  stepEvidenceFrom,
  type JsonObject,
} from '../supplierAssuranceRunner.js';
import { screenOutcome } from './requirements.js';
import type { CheckExecutor } from './types.js';

export function compliantCallExecutor(options: {
  compliantCall: (body: JsonObject, step: number) => Promise<unknown>;
  mandateId: string;
}): CheckExecutor {
  const { registry, vendorVerify, screenA } = SUPPLIER_DILIGENCE_CASES.specialists;
  return {
    async check({ kind, searchName, screenProvider, state }) {
      const parent = kind === 'registry' ? registry : vendorVerify;
      const stepNumber = state.checks.length + 1;
      const body = compliantCallBody({
        parent,
        screen: { ...screenA, minerId: screenProvider },
        supplier: state.supplier,
        mandateId: options.mandateId,
        description: `Agent run ${state.caseId}: ${kind} check ${stepNumber}`,
        // A later screen that disagrees with a clear one goes to a person.
        disputeHit: state.checks.some((check) => screenOutcome(check.step) === 'clear'),
      });
      body.params = fillParams(parent.params, { ...state.supplier, name: searchName });
      const started = Date.now();
      try {
        const response = await options.compliantCall(body, stepNumber);
        return stepEvidenceFrom(
          response,
          stepNumber,
          Date.now() - started,
          parent.minerId,
          state.supplier.name,
        );
      } catch (error) {
        return {
          step: stepNumber,
          parentPurchased: false,
          latencyMs: Date.now() - started,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },
  };
}
