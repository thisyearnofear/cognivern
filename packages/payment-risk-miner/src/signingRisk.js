import {
  isBytes32Hex,
  isHexData,
  normalizeChain,
  normalizeHexAddress,
  strip0x,
} from './address.js';

const SELECTORS = {
  approve: '095ea7b3',
  setApprovalForAll: 'a22cb465',
  increaseAllowance: '39509351',
  decreaseAllowance: 'a457c2d7',
  permit: 'd505accf',
  transfer: 'a9059cbb',
  transferFrom: '23b872dd',
};

const UINT256_MAX = (1n << 256n) - 1n;
const LARGE_ALLOWANCE_THRESHOLD = 1n << 128n;

function signal(code, severity, detail) {
  return { code, severity, detail };
}

export function parsePayload(payload) {
  if (payload && typeof payload === 'object') return { kind: 'json', value: payload };
  if (typeof payload !== 'string' || !payload.trim()) return { kind: 'invalid' };
  const trimmed = payload.trim();
  if (isBytes32Hex(trimmed)) return { kind: 'bytes32', value: trimmed };
  if (isHexData(trimmed) && trimmed.length > 2) return { kind: 'rawHex', value: trimmed };
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return { kind: 'json', value: JSON.parse(trimmed) };
    } catch {
      return { kind: 'invalidJson', value: trimmed };
    }
  }
  return { kind: 'message', value: trimmed };
}

function wordAt(data, index) {
  const body = strip0x(data).slice(8);
  return body.slice(index * 64, (index + 1) * 64);
}

function addressFromWord(word) {
  if (!word || word.length !== 64) return null;
  return normalizeHexAddress(`0x${word.slice(-40)}`);
}

function bigintFromWord(word) {
  if (!word || word.length !== 64) return null;
  return BigInt(`0x${word}`);
}

function boolFromWord(word) {
  const value = bigintFromWord(word);
  if (value === null) return null;
  return value !== 0n;
}

function isHugeAllowance(amount) {
  return amount !== null && amount >= LARGE_ALLOWANCE_THRESHOLD;
}

function allowanceDetail(amount) {
  if (amount === UINT256_MAX) return 'unlimited uint256 allowance';
  if (isHugeAllowance(amount)) return 'very large token allowance';
  return 'token allowance';
}

function analyzeCalldata(data) {
  if (!isHexData(data || '0x')) {
    return {
      riskLevel: 'HIGH',
      recommendation: 'reject',
      signals: [signal('malformed_calldata', 'high', 'transaction calldata is not valid hex')],
    };
  }
  const body = strip0x(data || '0x');
  if (!body) {
    return {
      riskLevel: 'LOW',
      recommendation: 'sign',
      signals: [signal('native_transfer_or_plain_call', 'info', 'no contract calldata was supplied')],
    };
  }
  if (body.length < 8) {
    return {
      riskLevel: 'MEDIUM',
      recommendation: 'caution',
      signals: [signal('unrecognized_short_calldata', 'medium', 'calldata is shorter than a function selector')],
    };
  }

  const selector = body.slice(0, 8).toLowerCase();
  if (selector === SELECTORS.approve || selector === SELECTORS.increaseAllowance || selector === SELECTORS.decreaseAllowance) {
    const spender = addressFromWord(wordAt(data, 0));
    const amount = bigintFromWord(wordAt(data, 1));
    const huge = isHugeAllowance(amount);
    const decrease = selector === SELECTORS.decreaseAllowance;
    const signals = [
      signal(
        decrease ? 'decrease_token_allowance' : 'token_allowance_grant',
        decrease ? 'medium' : huge ? 'critical' : 'high',
        `${decrease ? 'decreases' : 'grants'} ${allowanceDetail(amount)}${spender ? ` to spender ${spender}` : ''}`,
      ),
    ];
    if (!spender) signals.push(signal('unparseable_spender', 'high', 'spender address could not be decoded'));
    if (!decrease && huge) {
      return { riskLevel: 'CRITICAL', recommendation: 'reject', signals };
    }
    return {
      riskLevel: decrease ? 'MEDIUM' : 'HIGH',
      recommendation: 'caution',
      signals,
    };
  }

  if (selector === SELECTORS.setApprovalForAll) {
    const operator = addressFromWord(wordAt(data, 0));
    const approved = boolFromWord(wordAt(data, 1));
    const granting = approved === true;
    return {
      riskLevel: granting ? 'CRITICAL' : 'MEDIUM',
      recommendation: granting ? 'reject' : 'caution',
      signals: [
        signal(
          granting ? 'approval_for_all_grant' : 'approval_for_all_revocation',
          granting ? 'critical' : 'medium',
          `${granting ? 'grants' : 'revokes'} permission to transfer all assets in the collection${operator ? ` for operator ${operator}` : ''}`,
        ),
      ],
    };
  }

  if (selector === SELECTORS.permit) {
    const spender = addressFromWord(wordAt(data, 1));
    const amount = bigintFromWord(wordAt(data, 2));
    const huge = isHugeAllowance(amount);
    return {
      riskLevel: huge ? 'CRITICAL' : 'HIGH',
      recommendation: huge ? 'reject' : 'caution',
      signals: [
        signal(
          'token_permit_allowance',
          huge ? 'critical' : 'high',
          `permit authorizes ${allowanceDetail(amount)}${spender ? ` for spender ${spender}` : ''}`,
        ),
      ],
    };
  }

  if (selector === SELECTORS.transfer || selector === SELECTORS.transferFrom) {
    return {
      riskLevel: 'MEDIUM',
      recommendation: 'caution',
      signals: [signal('asset_transfer_calldata', 'medium', 'calldata moves tokens or assets directly')],
    };
  }

  return {
    riskLevel: 'MEDIUM',
    recommendation: 'caution',
    signals: [signal('unrecognized_contract_call', 'medium', `unrecognized function selector 0x${selector}`)],
  };
}

export function extractSigningEntities(payload) {
  const parsed = parsePayload(payload);
  const addresses = new Set();
  const add = (value) => {
    const normalized = normalizeHexAddress(String(value ?? ''));
    if (normalized) addresses.add(normalized);
  };
  if (parsed.kind !== 'json') return { parsed, addresses: [] };
  const value = parsed.value;
  if (looksLikeTransaction(value)) {
    add(value.to);
    const data = String(value.data ?? value.input ?? '0x');
    if (isHexData(data) && strip0x(data).length >= 8) {
      const selector = strip0x(data).slice(0, 8).toLowerCase();
      if (selector === SELECTORS.approve || selector === SELECTORS.increaseAllowance || selector === SELECTORS.decreaseAllowance) {
        add(addressFromWord(wordAt(data, 0)));
      } else if (selector === SELECTORS.setApprovalForAll) {
        add(addressFromWord(wordAt(data, 0)));
      } else if (selector === SELECTORS.permit) {
        add(addressFromWord(wordAt(data, 1)));
      } else if (selector === SELECTORS.transfer) {
        add(addressFromWord(wordAt(data, 0)));
      } else if (selector === SELECTORS.transferFrom) {
        add(addressFromWord(wordAt(data, 1)));
      }
    }
  }
  if (looksLikeTypedData(value)) {
    add(value.domain?.verifyingContract);
    const message = value.message && typeof value.message === 'object' ? value.message : {};
    for (const key of ['spender', 'operator', 'recipient', 'verifyingContract']) add(message[key]);
    for (const item of collectValuesByKey(message, new Set(['spender', 'operator', 'recipient']))) add(item.value);
  }
  return { parsed, addresses: [...addresses] };
}

function looksLikeTypedData(value) {
  return value && typeof value === 'object' && !Array.isArray(value) && value.types && value.message;
}

function collectValuesByKey(value, wantedKeys, depth = 0, found = []) {
  if (depth > 5 || value === null || value === undefined) return found;
  if (Array.isArray(value)) {
    for (const item of value) collectValuesByKey(item, wantedKeys, depth + 1, found);
    return found;
  }
  if (typeof value !== 'object') return found;
  for (const [key, item] of Object.entries(value)) {
    if (wantedKeys.has(key.toLowerCase())) found.push({ key, value: item });
    collectValuesByKey(item, wantedKeys, depth + 1, found);
  }
  return found;
}

function bigintLike(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  return BigInt(value);
}

function firstAddressInMessage(message, keys) {
  for (const key of keys) {
    const direct = normalizeHexAddress(String(message[key] ?? ''));
    if (direct) return direct;
  }
  const nested = collectValuesByKey(message, new Set(keys));
  for (const item of nested) {
    const address = normalizeHexAddress(String(item.value ?? ''));
    if (address) return address;
  }
  return null;
}

function largestAmountInMessage(message) {
  const keys = new Set(['value', 'amount', 'allowance', 'permittedamount', 'endamount', 'startamount']);
  let largest = null;
  for (const item of collectValuesByKey(message, keys)) {
    const amount = bigintLike(item.value);
    if (amount !== null && (largest === null || amount > largest)) largest = amount;
  }
  return largest;
}

function hasZeroPricedOrderComponent(message) {
  const containers = collectValuesByKey(message, new Set(['consideration', 'offer']));
  const amountKeys = new Set(['startamount', 'endamount', 'amount']);
  for (const container of containers) {
    const items = Array.isArray(container.value) ? container.value : [container.value];
    for (const item of items) {
      for (const amount of collectValuesByKey(item, amountKeys)) {
        const parsed = bigintLike(amount.value);
        if (parsed === 0n) return true;
      }
    }
  }
  return false;
}

function analyzeTypedData(value) {
  const primaryType = typeof value.primaryType === 'string' ? value.primaryType : 'unknown';
  const message = value.message && typeof value.message === 'object' ? value.message : {};
  const typeName = primaryType.toLowerCase();
  const signals = [signal('typed_data_signature', 'info', `EIP-712-style typed data primary type ${primaryType}`)];

  if (typeName.includes('permit')) {
    const spender = firstAddressInMessage(message, ['spender', 'operator']);
    const amount = largestAmountInMessage(message);
    const huge = isHugeAllowance(amount);
    const allowanceShape = typeName.includes('permit2') || typeName.includes('permitsingle') || typeName.includes('permitbatch')
      ? 'Permit2-style token permission'
      : 'token permit';
    signals.push(signal(
      'token_permit_typed_data',
      huge ? 'critical' : 'high',
      `${allowanceShape} grants ${allowanceDetail(amount)}${spender ? ` to spender/operator ${spender}` : ''}`,
    ));
    return {
      riskLevel: huge ? 'CRITICAL' : 'HIGH',
      recommendation: huge ? 'reject' : 'caution',
      signals,
    };
  }

  if (typeName.includes('order') || typeName.includes('bid') || typeName.includes('sale') || typeName.includes('listing')) {
    const zeroPriced = hasZeroPricedOrderComponent(message);
    signals.push(signal(
      zeroPriced ? 'zero_priced_asset_order' : 'asset_order_signature',
      zeroPriced ? 'critical' : 'high',
      zeroPriced
        ? 'typed data appears to authorize an asset order with a zero-priced offer or consideration component'
        : 'typed data appears to authorize an asset order, bid, sale, or listing',
    ));
    return {
      riskLevel: zeroPriced ? 'CRITICAL' : 'HIGH',
      recommendation: zeroPriced ? 'reject' : 'caution',
      signals,
    };
  }

  signals.push(signal('unclassified_typed_data', 'medium', 'typed data purpose could not be classified deterministically'));
  return { riskLevel: 'MEDIUM', recommendation: 'caution', signals };
}

function looksLikeTransaction(value) {
  return value && typeof value === 'object' && !Array.isArray(value) && ('to' in value || 'data' in value || 'value' in value);
}

function analyzeTransaction(value) {
  const signals = [];
  const to = normalizeHexAddress(String(value.to ?? ''));
  if (!to) signals.push(signal('missing_or_invalid_recipient', 'high', 'transaction recipient is missing or is not an EVM hex address'));
  const call = analyzeCalldata(String(value.data ?? value.input ?? '0x'));
  signals.push(...call.signals);
  const valueRaw = value.value ?? 0;
  try {
    if (BigInt(valueRaw) > 0n) signals.push(signal('native_value_transfer', 'medium', 'transaction carries native-chain value'));
  } catch {
    signals.push(signal('unparseable_native_value', 'medium', 'transaction value could not be parsed'));
  }

  if (!to && call.riskLevel === 'LOW') {
    return { riskLevel: 'HIGH', recommendation: 'reject', signals };
  }
  return { ...call, signals };
}

function analyzeMessage(message, origin) {
  const lower = message.toLowerCase();
  const signals = [];
  if (/private key|seed phrase|mnemonic|secret key/.test(lower)) {
    signals.push(signal('secret_material_request', 'critical', 'message asks for private-key or seed material'));
    return { riskLevel: 'CRITICAL', recommendation: 'reject', signals };
  }
  if (/approve|allowance|permit|authorize|authorise/.test(lower)) {
    signals.push(signal('authorization_language', 'high', 'plain-text message uses authorization or allowance language'));
    return { riskLevel: 'HIGH', recommendation: 'caution', signals };
  }
  if (origin && /[^\x00-\x7F]/.test(origin)) {
    signals.push(signal('non_ascii_origin', 'medium', 'origin contains non-ASCII characters that may obscure lookalike domains'));
    return { riskLevel: 'MEDIUM', recommendation: 'caution', signals };
  }
  signals.push(signal('plain_message', 'low', 'no deterministic dangerous signing pattern was found'));
  return { riskLevel: 'LOW', recommendation: 'sign', signals };
}

export function analyzeSigningRisk({ payload, chain, origin } = {}) {
  const normalizedChain = normalizeChain(chain);
  const parsed = parsePayload(payload);
  let result;

  if (parsed.kind === 'invalid') {
    result = {
      riskLevel: 'HIGH',
      recommendation: 'reject',
      signals: [signal('missing_payload', 'high', 'no signable payload was supplied')],
    };
  } else if (parsed.kind === 'bytes32') {
    result = {
      riskLevel: 'CRITICAL',
      recommendation: 'reject',
      signals: [signal('blind_hash_signing', 'critical', 'payload is a bare 32-byte hash with no human-readable meaning')],
    };
  } else if (parsed.kind === 'rawHex') {
    result = {
      riskLevel: 'HIGH',
      recommendation: 'reject',
      signals: [signal('raw_hex_signing', 'high', 'payload is raw hexadecimal data rather than structured transaction or typed data')],
    };
  } else if (parsed.kind === 'invalidJson') {
    result = {
      riskLevel: 'HIGH',
      recommendation: 'reject',
      signals: [signal('malformed_json_payload', 'high', 'payload looks like JSON but cannot be parsed')],
    };
  } else if (parsed.kind === 'json' && looksLikeTypedData(parsed.value)) {
    result = analyzeTypedData(parsed.value);
  } else if (parsed.kind === 'json' && looksLikeTransaction(parsed.value)) {
    result = analyzeTransaction(parsed.value);
  } else if (parsed.kind === 'json') {
    result = {
      riskLevel: 'MEDIUM',
      recommendation: 'caution',
      signals: [signal('unclassified_json_payload', 'medium', 'JSON payload is neither recognized typed data nor a recognized transaction shape')],
    };
  } else {
    result = analyzeMessage(parsed.value, origin);
  }

  const signals = [...result.signals];
  if (!normalizedChain) {
    signals.push(signal('missing_chain', 'medium', 'chain was missing or not supplied as a string'));
    if (result.riskLevel === 'LOW') {
      result = { ...result, riskLevel: 'MEDIUM', recommendation: 'caution' };
    }
  }
  if (origin) signals.push(signal('origin_context', 'info', `signature request origin: ${origin}`));

  return {
    recommendation: result.recommendation,
    risk_level: result.riskLevel,
    signals,
    summary: summarize(result.recommendation, result.riskLevel, signals),
  };
}

function summarize(recommendation, riskLevel, signals) {
  const primary = signals.find((item) => item.severity === 'critical') ?? signals.find((item) => item.severity === 'high') ?? signals[0];
  const detail = primary ? primary.detail : 'no dominant signal was identified';
  return `${recommendation.toUpperCase()} (${riskLevel}): ${detail}. Deterministic assessment only; verify the destination, spender and origin independently before signing.`;
}
