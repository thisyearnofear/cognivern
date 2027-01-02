export function normalizeHexAddress(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(trimmed)) return null;
  return `0x${trimmed.slice(2).toLowerCase()}`;
}

export function hexBody(value) {
  const normalized = normalizeHexAddress(value);
  return normalized ? normalized.slice(2) : null;
}

export function normalizeChain(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  return value.trim().toLowerCase().replace(/^eip155:/, '');
}

export function sharedPrefixLength(a, b) {
  let count = 0;
  while (count < a.length && count < b.length && a[count] === b[count]) count += 1;
  return count;
}

export function sharedSuffixLength(a, b) {
  let count = 0;
  while (
    count < a.length &&
    count < b.length &&
    a[a.length - 1 - count] === b[b.length - 1 - count]
  ) {
    count += 1;
  }
  return count;
}

export function isBytes32Hex(value) {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value.trim());
}

export function isHexData(value) {
  return typeof value === 'string' && /^0x(?:[0-9a-fA-F]{2})*$/.test(value.trim());
}

export function strip0x(value) {
  return value.startsWith('0x') ? value.slice(2) : value;
}
