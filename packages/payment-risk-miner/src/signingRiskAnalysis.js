import { fetchGoPlusAddressSecurity, fetchGoPlusPhishingSite } from './goplus.js';
import { analyzeSigningRisk, extractSigningEntities } from './signingRisk.js';

const RISK_ORDER = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };
const RECOMMENDATION_ORDER = { sign: 0, caution: 1, reject: 2 };
const CRITICAL_FLAGS = new Set([
  'sanctioned',
  'cybercrime',
  'phishing_activities',
  'stealing_attack',
  'money_laundering',
]);
const HIGH_FLAGS = new Set([
  'mixer',
  'blacklist_doubt',
  'honeypot_related_address',
  'darkweb_transactions',
  'financial_crime',
  'blackmail_activities',
  'malicious_mining_activities',
  'fake_token',
  'gas_abuse',
  'reinit',
]);
const NON_RISK_METADATA = new Set(['contract_address', 'data_source']);

function signal(code, severity, detail) {
  return { code, severity, detail };
}

function maxRisk(current, candidate) {
  return RISK_ORDER[candidate] > RISK_ORDER[current] ? candidate : current;
}

function maxRecommendation(current, candidate) {
  return RECOMMENDATION_ORDER[candidate] > RECOMMENDATION_ORDER[current] ? candidate : current;
}

function primarySigningNextAction(recommendation, signals) {
  const codes = new Set(signals.map((item) => item.code));
  if (codes.has('secret_material_request')) {
    return 'Never sign or submit seed phrases, private keys, or secret material. Close the request and treat the requester as hostile.';
  }
  if (codes.has('blind_hash_signing')) {
    return 'Do not sign an unreadable hash. Require the wallet or application to decode the transaction or typed data into human-readable fields; reject it if it cannot.';
  }
  if (codes.has('goplus_phishing_site_detected')) {
    return 'Close the requesting site and verify the official URL through an independent channel before considering any signature.';
  }
  if (codes.has('token_allowance_grant') || codes.has('approval_for_all_grant') || codes.has('token_permit_allowance') || codes.has('token_permit_typed_data')) {
    return 'Do not sign standing or unlimited permission unless it is expected and independently verified. Prefer the smallest bounded, time-limited allowance and revoke permissions you no longer use.';
  }
  if (codes.has('zero_priced_asset_order') || codes.has('asset_order_signature')) {
    return 'Do not sign the order until the asset, price, counterparty, marketplace, and expiration match the action you intended.';
  }
  if (recommendation === 'reject') {
    return 'Do not sign. Reject the request unless independent verification proves the decoded effect is exactly what you intended.';
  }
  if (recommendation === 'caution') {
    return 'Pause before signing. Verify recipient, spender, amount, chain, origin, and decoded effect; sign only if every field matches the intended action.';
  }
  return 'No critical deterministic signal was found. Confirm the recipient or spender, amount, chain, and origin before signing.';
}

function signingNextAction(recommendation, signals) {
  const action = primarySigningNextAction(recommendation, signals);
  const unavailable = signals.some((item) => item.code.endsWith('source_unavailable'));
  if (!unavailable || /incomplete/i.test(action)) return action;
  return `${action} Treat unavailable external evidence as incomplete, not clean.`;
}

function withNextAction(result) {
  return {
    ...result,
    next_action: signingNextAction(result.recommendation, result.signals ?? []),
  };
}

function riskyGoPlusFields(result) {
  const risky = [];
  for (const [key, value] of Object.entries(result ?? {})) {
    if (NON_RISK_METADATA.has(key)) continue;
    if (String(value) !== '1') continue;
    if (CRITICAL_FLAGS.has(key)) risky.push({ key, severity: 'critical' });
    else if (HIGH_FLAGS.has(key)) risky.push({ key, severity: 'high' });
    else risky.push({ key, severity: 'medium' });
  }
  return risky;
}

export async function analyzeSigningRiskWithEvidence(input = {}, options = {}) {
  const base = analyzeSigningRisk(input);
  if (options.useGoPlus === false) return withNextAction(base);
  const fetchImpl = options.fetchImpl ?? fetch;
  const { addresses } = extractSigningEntities(input.payload);
  const checks = [];
  for (const address of [...new Set(addresses)].slice(0, options.maxAddresses ?? 3)) {
    checks.push({ kind: 'address', address, promise: fetchGoPlusAddressSecurity({ address, chain: input.chain, fetchImpl }) });
  }
  if (input.origin) {
    checks.push({ kind: 'origin', origin: input.origin, promise: fetchGoPlusPhishingSite({ origin: input.origin, fetchImpl }) });
  }
  if (!checks.length) return withNextAction(base);

  const settled = await Promise.all(checks.map(async (check) => ({ ...check, result: await check.promise })));
  const signals = [...base.signals];
  let riskLevel = base.risk_level;
  let recommendation = base.recommendation;
  let externalCritical = false;
  let externalHigh = false;

  for (const item of settled) {
    if (!item.result.ok) {
      signals.push(signal(
        item.kind === 'origin' ? 'goplus_phishing_source_unavailable' : 'goplus_address_source_unavailable',
        'medium',
        `${item.kind === 'origin' ? 'phishing-site' : 'address-security'} evidence unavailable for ${item.address ?? item.origin}: ${item.result.reason}`,
      ));
      continue;
    }
    if (item.kind === 'origin') {
      const phishing = Number(item.result.result?.phishing_site ?? 0) === 1;
      signals.push(signal(
        phishing ? 'goplus_phishing_site_detected' : 'goplus_phishing_site_clear',
        phishing ? 'critical' : 'info',
        phishing ? `GoPlus reports ${item.origin} as a phishing site` : `GoPlus did not report ${item.origin} as a phishing site`,
      ));
      if (phishing) externalCritical = true;
      continue;
    }
    const risky = riskyGoPlusFields(item.result.result);
    if (risky.length) {
      const worst = risky.some((entry) => entry.severity === 'critical') ? 'critical' : 'high';
      signals.push(signal(
        'goplus_address_risk_flags',
        worst,
        `GoPlus flags ${item.address}: ${risky.map((entry) => entry.key).join(', ')}`,
      ));
      if (worst === 'critical') externalCritical = true;
      else externalHigh = true;
    } else {
      signals.push(signal('goplus_address_no_flags', 'info', `GoPlus returned no risk flags for ${item.address}; absence of flags is not proof of safety`));
    }
  }

  if (externalCritical) {
    riskLevel = maxRisk(riskLevel, 'CRITICAL');
    recommendation = maxRecommendation(recommendation, 'reject');
  } else if (externalHigh) {
    riskLevel = maxRisk(riskLevel, 'HIGH');
    recommendation = maxRecommendation(recommendation, 'caution');
  }

  return withNextAction({
    recommendation,
    risk_level: riskLevel,
    signals,
    summary: summarizeWithEvidence(recommendation, riskLevel, signals),
  });
}

function summarizeWithEvidence(recommendation, riskLevel, signals) {
  const primary = signals.find((item) => item.severity === 'critical') ?? signals.find((item) => item.severity === 'high') ?? signals[0];
  const unavailable = signals.filter((item) => item.code.endsWith('source_unavailable')).length;
  const suffix = unavailable ? ` ${unavailable} external evidence source(s) were unavailable and were not treated as clean.` : '';
  return `${recommendation.toUpperCase()} (${riskLevel}): ${primary ? primary.detail : 'no dominant signal was identified'}.${suffix} Verify destination, spender and origin independently before signing.`;
}
