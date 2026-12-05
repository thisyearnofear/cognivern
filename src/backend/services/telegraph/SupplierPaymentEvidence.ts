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


function riskPathSegment(key: string): string {
  // Public diagnostics may expose schema positions, but not arbitrary payload
  // values. Human-readable or dynamic object keys are collapsed to `field`.
  return /^[a-z][a-z0-9_]{0,39}$/.test(key) ? key : 'field';
}

export interface PayloadRiskLocations {
  parentReviewRequired: string[];
  parentUnverified: string[];
  sourceUnavailable: string[];
  sourceStale: string[];
  truncated: boolean;
}

/**
 * Location-aware companion to payloadRiskSignals. Paths identify schema
 * positions such as `payload.sanctions` or `payload.checks[1]`; they never
 * copy names, details, subjects, or other payload values into artifacts.
 */
export function payloadRiskLocations(payload: unknown): PayloadRiskLocations {
  const out: PayloadRiskLocations = {
    parentReviewRequired: [],
    parentUnverified: [],
    sourceUnavailable: [],
    sourceStale: [],
    truncated: false,
  };
  const add = (key: 'parentReviewRequired' | 'parentUnverified' | 'sourceUnavailable' | 'sourceStale', path: string) => {
    if (out[key].includes(path)) return;
    if (out[key].length >= 10) {
      out.truncated = true;
      return;
    }
    out[key].push(path);
  };
  const visit = (value: unknown, path: string): void => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${path}[${index}]`));
      return;
    }
    if (typeof value !== 'object' || value === null) return;
    const obj = value as Record<string, unknown>;
    if (obj.review_required === true || obj.reviewRequired === true) {
      add('parentReviewRequired', path);
    }
    if (obj.verified === false) add('parentUnverified', path);
    if (obj.available === false) add('sourceUnavailable', path);
    for (const [ageKey, maxKey] of [
      ['age_seconds', 'max_age_seconds'],
      ['ageSeconds', 'maxAgeSeconds'],
    ] as const) {
      const age = obj[ageKey];
      const max = obj[maxKey];
      if (typeof age === 'number' && typeof max === 'number' && age > max) {
        add('sourceStale', path);
      }
    }
    for (const [key, child] of Object.entries(obj)) {
      if (typeof child === 'object' && child !== null) {
        visit(child, `${path}.${riskPathSegment(key)}`);
      }
    }
  };
  visit(payload, 'payload');
  return out;
}

function addLocationSignals(reasons: Set<string>, payload: unknown): void {
  const locations = payloadRiskLocations(payload);
  for (const path of locations.parentReviewRequired) {
    reasons.add(`parent_review_required_at:${path}`);
  }
  for (const path of locations.parentUnverified) {
    reasons.add(`parent_unverified_at:${path}`);
  }
  for (const path of locations.sourceUnavailable) {
    reasons.add(`source_unavailable_at:${path}`);
  }
  for (const path of locations.sourceStale) {
    reasons.add(`source_stale_at:${path}`);
  }
  if (locations.truncated) reasons.add('risk_location_details_truncated');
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
 * the expected verified outcome. For legacy miner `7396` / current DataWire miner `4474` that includes BOTH
 * SDN and non-SDN sources being available, non-matching, and within their
 * own maximum ages; for VulnRank miners `7310099`/`6161` it requires the stricter
 * check-row shape above. An absent or `null` source/check field is never
 * read as clear; this is a shape check, not a live dataset-provenance
 * guarantee. Unknown miner ids never qualify.
 */

function hasOnlyUnsupportedRegistryCrossCheck(payload: unknown): boolean {
  if (!record(payload) || !record(payload.cross_check)) return false;
  const reason = payload.cross_check.reason;
  const locations = payloadRiskLocations(payload);
  return (
    locations.sourceUnavailable.length > 0 &&
    locations.sourceUnavailable.every((path) => path === 'payload.cross_check') &&
    typeof reason === 'string' &&
    /no supported keyless national profile/i.test(reason)
  );
}

function addSufficiencyDiagnostics(
  minerId: string,
  payload: unknown,
  subjectName: unknown,
  reasons: Set<string>,
): void {
  if (!record(payload)) {
    reasons.add('incomplete_evidence_shape:missing_parent_payload');
    return;
  }

  if (['7393', '4471'].includes(minerId)) {
    if (normal(payload.legal_name) === '') reasons.add('incomplete_evidence_field:legal_name');
    else if (normal(subjectName) !== '' && normal(payload.legal_name) !== normal(subjectName)) {
      reasons.add('incomplete_evidence_check:legal_name_mismatch');
    }
    if (normal(payload.entity_status) === '') reasons.add('incomplete_evidence_field:entity_status');
    else if (normal(payload.entity_status) !== 'active') {
      reasons.add('incomplete_evidence_check:entity_status_not_active');
    }
    if (payload.found !== true) reasons.add('incomplete_evidence_check:registry_lookup_not_found');
    return;
  }

  if (['7396', '4474'].includes(minerId)) {
    if (normal(payload.legal_name) === '') reasons.add('incomplete_evidence_field:legal_name');
    else if (normal(subjectName) !== '' && normal(payload.legal_name) !== normal(subjectName)) {
      reasons.add('incomplete_evidence_check:legal_name_mismatch');
    }
    if (normal(payload.entity_status) !== 'active') {
      reasons.add('incomplete_evidence_check:entity_status_not_active');
    }
    if (payload.verified !== true) reasons.add('incomplete_evidence_check:vendor_not_verified');
    if (normal(payload.verdict) !== 'verified') reasons.add('incomplete_evidence_check:verdict_not_verified');
    if (payload.review_required !== false) reasons.add('incomplete_evidence_check:review_flag_not_clear');
    const sanctions = payload.sanctions;
    if (!record(sanctions)) reasons.add('incomplete_evidence_field:sanctions');
    else if (!clearSource(sanctions)) reasons.add('incomplete_evidence_check:sanctions_not_clear');
    const nonSdn = record(sanctions) ? sanctions.non_sdn : undefined;
    if (!record(nonSdn)) reasons.add('incomplete_evidence_field:sanctions_non_sdn');
    else if (!clearSource(nonSdn)) reasons.add('incomplete_evidence_check:non_sdn_not_clear');
    return;
  }

  if (['7310099', '6161'].includes(minerId)) {
    if (payload.outcome !== 'ok') reasons.add('incomplete_evidence_check:vendor_outcome_not_ok');
    if (normal(payload.verdict) !== 'verified') reasons.add('incomplete_evidence_check:verdict_not_verified');
    if (normal(payload.registered_name) === '') reasons.add('incomplete_evidence_field:registered_name');
    else if (normal(subjectName) !== '' && normal(payload.registered_name) !== normal(subjectName)) {
      reasons.add('incomplete_evidence_check:registered_name_mismatch');
    }
    if (typeof payload.as_of !== 'string' || !Number.isFinite(Date.parse(payload.as_of))) {
      reasons.add('incomplete_evidence_field:as_of');
    }
    if (!Array.isArray(payload.flags)) reasons.add('incomplete_evidence_field:flags');
    else if (payload.flags.length !== 0) reasons.add('incomplete_evidence_check:flags_present');

    const rows = checkRows(payload);
    const gleif = findUniqueCheck(rows, 'gleif');
    const sanctions = findUniqueCheck(rows, 'sanctions');
    if (!gleif) reasons.add('incomplete_evidence_check:gleif_check_missing_or_ambiguous');
    else if (normal(gleif.status) !== 'found') reasons.add('incomplete_evidence_check:gleif_not_found');
    else if (
      typeof gleif.detail !== 'string' ||
      !/(?:^|,\s*)status\s+active(?:,|$)/i.test(gleif.detail)
    ) {
      reasons.add('incomplete_evidence_check:gleif_status_not_active');
    }
    if (!sanctions) reasons.add('incomplete_evidence_check:sanctions_check_missing_or_ambiguous');
    else if (normal(sanctions.status) !== 'no_match') {
      reasons.add('incomplete_evidence_check:sanctions_not_no_match');
    }
    return;
  }

  reasons.add('incomplete_evidence_check:unknown_parent_miner');
}

export function supplierParentRiskSignals(
  minerId: string,
  payload: unknown,
  subjectName: unknown,
): string[] {
  const reasons = new Set(payloadRiskSignals(payload));
  addLocationSignals(reasons, payload);
  // DataWire's registry payload uses GLEIF as its primary keyless source. Its
  // optional `cross_check` object is unavailable for jurisdictions without a
  // supported keyless national profile; that is a capability boundary, not an
  // upstream source outage, and must not turn an otherwise positive exact
  // registry identity into a non-answer. A true cross-check error or any other
  // unavailable source remains fail-closed.
  if (
    ['7393', '4471'].includes(minerId) &&
    hasOnlyUnsupportedRegistryCrossCheck(payload)
  ) {
    reasons.delete('source_unavailable');
    reasons.delete('source_unavailable_at:payload.cross_check');
  }
  const identity =
    record(payload) &&
    normal(subjectName) !== '' &&
    normal(payload.legal_name) === normal(subjectName) &&
    normal(payload.entity_status) === 'active';
  const sufficient =
    ['7393', '4471'].includes(minerId)
      ? identity && payload.found === true
      : ['7396', '4474'].includes(minerId)
        ? identity &&
          payload.verified === true &&
          normal(payload.verdict) === 'verified' &&
          payload.review_required === false &&
          record(payload.sanctions) &&
          clearSource(payload.sanctions) &&
          clearSource(payload.sanctions.non_sdn)
        : ['7310099', '6161'].includes(minerId) && vulnRankVendorEvidenceSufficient(payload, subjectName);
  if (!sufficient) {
    reasons.add('incomplete_evidence');
    addSufficiencyDiagnostics(minerId, payload, subjectName, reasons);
  }
  return [...reasons].sort();
}
