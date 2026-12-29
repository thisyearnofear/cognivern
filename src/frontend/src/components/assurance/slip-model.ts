/**
 * Shared release-slip constants: the fixed canonical sample cases and
 * country display names. Agent/run mapping lives in agent-model.ts.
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

export const COUNTRY_NAMES: Record<string, string> = {
  HK: 'Hong Kong',
  IR: 'Iran',
  AE: 'United Arab Emirates',
  DE: 'Germany',
};
