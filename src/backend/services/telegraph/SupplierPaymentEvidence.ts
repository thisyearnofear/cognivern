/**
 * Structural evidence checks for Telegraph specialist payloads — shared by
 * the diligence collector (report-time gate) and the Gate 2 executor
 * (CRE-signal re-derivation at authorization time). Pure functions; no I/O.
 */

/**
 * Structural risk signals inside a specialist payload, independent of any
 * model reading. Miner schemas are heterogeneous, so this is a deliberately
 * conservative fail-closed heuristic: a false positive costs a human review,
 * a false negative costs an unsupported payment. Recursive — review flags
 * nested inside check results count exactly like top-level ones.
 *  - `review_required`/`reviewRequired` true → the specialist itself asks
 *    for a human;
 *  - `verified` false → the subject could not be verified;
 *  - `available` false → an upstream source (e.g. a sanctions list) could
 *    not be consulted, so the payload is a non-answer;
 *  - an `age_seconds`/`max_age_seconds` (or camelCase) pair with age beyond
 *    the maximum → the underlying source was stale on arrival.
 */
export function payloadRiskSignals(payload: unknown): string[] {
  const reasons = new Set<string>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (typeof value !== 'object' || value === null) return;
    const record = value as Record<string, unknown>;
    if (record.review_required === true || record.reviewRequired === true) {
      reasons.add('parent_review_required');
    }
    if (record.verified === false) reasons.add('parent_unverified');
    if (record.available === false) reasons.add('source_unavailable');
    for (const [ageKey, maxKey] of [
      ['age_seconds', 'max_age_seconds'],
      ['ageSeconds', 'maxAgeSeconds'],
    ] as const) {
      const age = record[ageKey];
      const max = record[maxKey];
      if (typeof age === 'number' && typeof max === 'number' && age > max) {
        reasons.add('source_stale');
      }
    }
    for (const item of Object.values(record)) walk(item);
  };
  walk(payload);
  return [...reasons].sort();
}

const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const normal = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
function clearSource(v: unknown): boolean {
  return (
    record(v) &&
    v.available === true &&
    v.match === false &&
    typeof v.age_seconds === 'number' &&
    Number.isFinite(v.age_seconds) &&
    v.age_seconds >= 0 &&
    typeof v.max_age_seconds === 'number' &&
    Number.isFinite(v.max_age_seconds) &&
    v.max_age_seconds > 0 &&
    v.age_seconds <= v.max_age_seconds
  );
}

function hasUnavailableSourceOutsideCrossCheck(value: unknown, insideCrossCheck = false): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => hasUnavailableSourceOutsideCrossCheck(item, insideCrossCheck));
  }
  if (!record(value)) return false;
  if (value.available === false && !insideCrossCheck) return true;
  return Object.entries(value).some(([key, item]) =>
    hasUnavailableSourceOutsideCrossCheck(
      item,
      insideCrossCheck || key === 'cross_check' || key === 'crossCheck',
    ),
  );
}

function checkRows(payload: unknown): Record<string, unknown>[] {
  return record(payload) && Array.isArray(payload.checks)
    ? payload.checks.filter(record)
    : [];
}

function findUniqueCheck(rows: Record<string, unknown>[], needle: string) {
  const lowered = needle.toLowerCase();
  const matches = rows.filter(
    (row) => typeof row.check === 'string' && row.check.toLowerCase().includes(lowered),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * Miner 7310099 vendor-verify uses a check-row schema rather than the older
 * 7396 scalar/source-object schema. Treat it as sufficient only when it
 * positively verifies the exact registered legal name, reports an ACTIVE
 * GLEIF identity, and reports no OFAC SDN/UN sanctions match. The `as_of`
 * field is required as payload freshness metadata, but it is not a
 * production-grade immutable source revision; that limitation is disclosed
 * in the Telegraph Season II evidence package.
 */
function vulnRankVendorEvidenceSufficient(payload: unknown, subjectName: unknown): boolean {
  if (!record(payload)) return false;
  if (payload.outcome !== 'ok' || normal(payload.verdict) !== 'verified') return false;
  if (normal(subjectName) === '' || normal(payload.registered_name) !== normal(subjectName)) {
    return false;
  }
  if (
    typeof payload.as_of !== 'string' ||
    payload.as_of.trim() === '' ||
    !Number.isFinite(Date.parse(payload.as_of))
  ) {
    return false;
  }
  if (!Array.isArray(payload.flags) || payload.flags.length !== 0) return false;

  const rows = checkRows(payload);
  const gleif = findUniqueCheck(rows, 'gleif');
  const sanctions = findUniqueCheck(rows, 'sanctions');
  return (
    record(gleif) &&
    normal(gleif.status) === 'found' &&
    typeof gleif.detail === 'string' &&
    /(?:^|,\s*)status\s+active(?:,|$)/i.test(gleif.detail) &&
    record(sanctions) &&
    normal(sanctions.status) === 'no_match' &&
    typeof sanctions.detail === 'string' &&
    sanctions.detail.toLowerCase().startsWith('no match in the ofac sdn or un')
  );
}

/**
 * Parent-step evidence sufficiency for the pinned supplier-diligence miners,
 * on top of the generic scanner. Conservative: a parent payload only
 * supports clearance when it positively identifies the subject AND reports
 * the expected verified outcome. For legacy miner `7396` that includes BOTH
 * SDN and non-SDN sources being available, non-matching, and within their
 * own maximum ages; for replacement miner `7310099` it requires the stricter
 * check-row shape above. An absent or `null` source/check field is never
 * read as clear; this is a shape check, not a live dataset-provenance
 * guarantee. Unknown miner ids never qualify.
 */
export function supplierParentRiskSignals(
  minerId: string,
  payload: unknown,
  subjectName: unknown,
): string[] {
  const reasons = new Set(payloadRiskSignals(payload));
  // DataWire's `cross_check` is optional corroboration, not the registry
  // source itself: for jurisdictions without a supported keyless national
  // profile it is always unavailable even when the primary GLEIF record is
  // present and fresh. Ignore only that subtree; unavailable evidence
  // anywhere else still fails closed.
  if (
    minerId === '7393' &&
    reasons.has('source_unavailable') &&
    !hasUnavailableSourceOutsideCrossCheck(payload)
  ) {
    reasons.delete('source_unavailable');
  }
  const identity =
    record(payload) &&
    normal(subjectName) !== '' &&
    normal(payload.legal_name) === normal(subjectName) &&
    normal(payload.entity_status) === 'active';
  const sufficient =
    minerId === '7393'
      ? identity && payload.found === true
      : minerId === '7396'
        ? identity &&
          payload.verified === true &&
          normal(payload.verdict) === 'verified' &&
          payload.review_required === false &&
          record(payload.sanctions) &&
          clearSource(payload.sanctions) &&
          clearSource(payload.sanctions.non_sdn)
        : minerId === '7310099' && vulnRankVendorEvidenceSufficient(payload, subjectName);
  if (!sufficient) reasons.add('incomplete_evidence');
  return [...reasons].sort();
}
