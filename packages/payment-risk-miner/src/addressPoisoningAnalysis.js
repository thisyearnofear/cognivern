import {
  hexBody,
  normalizeHexAddress,
  sharedPrefixLength,
  sharedSuffixLength,
} from './address.js';
import { compareAddressPoisoning } from './addressPoisoning.js';
import { fetchRoutescanTokenTransfers } from './routescan.js';

function signal(code, severity, detail) {
  return { code, severity, detail };
}

function poisoningNextAction(result) {
  const codes = new Set((result.signals ?? []).map((item) => item.code));
  if (result.poisoned) {
    return 'Do not pay the subject address. Re-copy the recipient from a verified invoice or payment channel and compare the full address, including middle characters, before release.';
  }
  if (codes.has('exact_address_match') || codes.has('subject_exact_counterparty_match')) {
    return 'The address matches the supplied reference or wallet history, but this is not invoice verification. Confirm first-payment details through an independent channel before release.';
  }
  if (codes.has('invalid_subject_address')) {
    return 'Do not pay this recipient. Supply a complete valid EVM address and verify it through an independent channel before release.';
  }
  if (codes.has('insufficient_comparison_evidence') || codes.has('wallet_history_unavailable') || codes.has('no_wallet_token_history')) {
    return 'Do not treat the result as clean. Supply the intended address or confirm the recipient out-of-band before release.';
  }
  return 'No lookalike was found in the available evidence. For a first payment, still confirm the full recipient address through an independent channel.';
}

function withNextAction(result) {
  return {
    ...result,
    next_action: poisoningNextAction(result),
  };
}

function counterpartyFor(transfer, wallet) {
  const from = normalizeHexAddress(transfer.from);
  const to = normalizeHexAddress(transfer.to);
  if (!from || !to) return null;
  return from === wallet ? to : from;
}

function lookalikeScore(subject, candidate) {
  if (!subject || !candidate || subject === candidate) return { prefix: 0, suffix: 0, similar: false };
  const prefix = sharedPrefixLength(subject, candidate);
  const suffix = sharedSuffixLength(subject, candidate);
  return { prefix, suffix, similar: prefix >= 3 && suffix >= 3 };
}

function analyzeHistoryShape(transfers, wallet) {
  const counterparties = new Map();
  for (const transfer of transfers) {
    const counterparty = counterpartyFor(transfer, wallet);
    if (!counterparty) continue;
    const record = counterparties.get(counterparty) ?? {
      address: counterparty,
      count: 0,
      zeroValueInbound: 0,
      nonZero: 0,
      samples: [],
    };
    record.count += 1;
    const inbound = normalizeHexAddress(transfer.to) === wallet;
    const zero = String(transfer.value ?? '0') === '0';
    if (zero && inbound) record.zeroValueInbound += 1;
    if (!zero) record.nonZero += 1;
    if (record.samples.length < 3) {
      record.samples.push({
        hash: transfer.hash,
        value: transfer.value,
        tokenSymbol: transfer.tokenSymbol,
        inbound,
      });
    }
    counterparties.set(counterparty, record);
  }
  return [...counterparties.values()];
}

function enrichWithWalletHistory(base, input, history) {
  const subject = normalizeHexAddress(input.address);
  const wallet = normalizeHexAddress(input.wallet);
  const signals = [...base.signals];
  if (!subject || !wallet) return base;

  const records = analyzeHistoryShape(history, wallet);
  signals.push(signal('wallet_history_source', 'info', `inspected ${history.length} recent token transfers and ${records.length} counterparties from Routescan`));
  if (!records.length) {
    signals.push(signal('no_wallet_token_history', 'medium', 'no recent token-transfer counterparties were available for comparison'));
    return withNextAction({
      ...base,
      signals,
      summary: 'INSUFFICIENT EVIDENCE: no recent wallet token-transfer history was available for counterparty comparison. Absence of a poisoning match is not assurance.',
    });
  }

  const subjectBody = hexBody(subject);
  const zeroOnlyRecord = records.find((record) => record.address === subject && record.count > 0 && record.nonZero === 0 && record.zeroValueInbound > 0);
  let bestMatch = null;
  for (const record of records) {
    if (record.address === subject) continue;
    const score = lookalikeScore(subjectBody, hexBody(record.address));
    if (score.similar && (!bestMatch || score.prefix + score.suffix > bestMatch.prefix + bestMatch.suffix)) {
      bestMatch = { ...score, record };
    }
  }

  if (bestMatch) {
    signals.push(signal(
      'wallet_history_lookalike_counterparty',
      'critical',
      `subject resembles prior counterparty ${bestMatch.record.address} (${bestMatch.prefix} leading/${bestMatch.suffix} trailing shared characters)${zeroOnlyRecord ? ' and appears only through zero-value inbound transfers' : ''}`,
    ));
    return withNextAction({
      poisoned: true,
      matched_address: bestMatch.record.address,
      signals,
      summary: `POISONED LOOKALIKE: the subject resembles prior wallet counterparty ${bestMatch.record.address}. Treat it as a poisoning-style lookalike until independently verified.`,
    });
  }

  const exact = records.find((record) => record.address === subject);
  if (exact) {
    signals.push(signal(
      exact.zeroValueInbound > 0 && exact.nonZero === 0 ? 'subject_zero_value_history_only' : 'subject_exact_counterparty_match',
      exact.zeroValueInbound > 0 && exact.nonZero === 0 ? 'medium' : 'info',
      exact.zeroValueInbound > 0 && exact.nonZero === 0
        ? 'subject appears in wallet history only through zero-value inbound token transfers'
        : 'subject exactly matches a counterparty in recent wallet token history',
    ));
  } else {
    signals.push(signal('subject_not_in_recent_history', 'medium', 'subject did not exactly match a recent token-transfer counterparty'));
  }

  return withNextAction({
    poisoned: false,
    matched_address: exact?.address ?? null,
    signals,
    summary: 'NO HISTORY LOOKALIKE MATCH: no sufficiently similar counterparty was found in recent wallet token history. This is limited evidence, not proof that the recipient is correct.',
  });
}

export async function analyzeAddressPoisoning(input = {}, options = {}) {
  const base = compareAddressPoisoning(input);
  if (base.poisoned || !normalizeHexAddress(input.wallet) || normalizeHexAddress(input.intended_address)) {
    return withNextAction(base);
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  const historyResult = await fetchRoutescanTokenTransfers({
    wallet: normalizeHexAddress(input.wallet),
    chain: input.chain,
    limit: options.limit ?? 100,
    fetchImpl,
  });
  if (!historyResult.ok) {
    return withNextAction({
      ...base,
      signals: [...base.signals, signal('wallet_history_unavailable', 'medium', historyResult.reason)],
      summary: 'INSUFFICIENT EVIDENCE: wallet-history lookup was unavailable, so counterparty poisoning could not be assessed. The unavailable source is not treated as a clean result.',
    });
  }
  return enrichWithWalletHistory(base, input, historyResult.transfers ?? []);
}
