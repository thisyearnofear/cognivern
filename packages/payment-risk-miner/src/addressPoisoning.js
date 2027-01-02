import {
  hexBody,
  normalizeChain,
  normalizeHexAddress,
  sharedPrefixLength,
  sharedSuffixLength,
} from './address.js';

function signal(code, severity, detail) {
  return { code, severity, detail };
}

export function compareAddressPoisoning({ address, intended_address: intendedAddress, wallet, chain } = {}) {
  const normalizedAddress = normalizeHexAddress(address);
  const normalizedIntended = normalizeHexAddress(intendedAddress);
  const normalizedWallet = normalizeHexAddress(wallet);
  const normalizedChain = normalizeChain(chain);
  const signals = [];

  if (!normalizedChain) signals.push(signal('missing_chain', 'medium', 'chain was missing or not supplied as a string'));
  if (!normalizedAddress) {
    return {
      poisoned: false,
      matched_address: null,
      signals: [...signals, signal('invalid_subject_address', 'high', 'subject address is not a valid EVM hex address')],
      summary: 'INSUFFICIENT EVIDENCE: the subject address is invalid, so poisoning cannot be assessed.',
    };
  }

  if (normalizedIntended) {
    const subject = hexBody(normalizedAddress);
    const intended = hexBody(normalizedIntended);
    if (subject === intended) {
      signals.push(signal('exact_address_match', 'info', 'subject and intended addresses match exactly after case normalization'));
      return {
        poisoned: false,
        matched_address: normalizedIntended,
        signals,
        summary: 'NOT POISONED: the subject matches the intended address exactly. Exact-match evidence does not prove the payment itself is safe.',
      };
    }

    const prefix = sharedPrefixLength(subject, intended);
    const suffix = sharedSuffixLength(subject, intended);
    const lookalike = prefix >= 3 && suffix >= 3;
    signals.push(signal(
      lookalike ? 'lookalike_prefix_suffix_collision' : 'address_differs_from_intended',
      lookalike ? 'critical' : 'medium',
      `subject shares ${prefix} leading and ${suffix} trailing hexadecimal characters with the intended address`,
    ));
    if (lookalike) {
      return {
        poisoned: true,
        matched_address: normalizedIntended,
        signals,
        summary: `POISONED LOOKALIKE: the subject differs from the intended address but shares ${prefix} leading and ${suffix} trailing characters. Treat it as a poisoning-style lookalike until independently verified.`,
      };
    }
    return {
      poisoned: false,
      matched_address: normalizedIntended,
      signals,
      summary: 'NO LOOKALIKE MATCH: the subject differs from the intended address and does not share enough leading/trailing characters to match the poisoning heuristic. This is not proof that the recipient is correct.',
    };
  }

  signals.push(signal('insufficient_comparison_evidence', 'medium', 'no valid intended address was supplied'));
  return {
    poisoned: false,
    matched_address: null,
    signals,
    summary: 'INSUFFICIENT EVIDENCE: no intended address was available for exact comparison. This proof of concept does not infer safety from the absence of a match.',
  };
}
