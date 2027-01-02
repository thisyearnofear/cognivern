import { cachedValue } from './cache.js';
const CHAIN_IDS = {
  ethereum: '1',
  base: '8453',
  avalanche: '43114',
  polygon: '137',
  arbitrum: '42161',
  optimism: '10',
  bsc: '56',
};

export function goplusChainId(chain) {
  return CHAIN_IDS[String(chain ?? '').toLowerCase().replace(/^eip155:/, '')] ?? null;
}

export async function fetchGoPlusAddressSecurity({ address, chain, fetchImpl = fetch } = {}) {
  const chainId = goplusChainId(chain);
  if (!chainId) return { ok: false, reason: `unsupported chain for GoPlus: ${chain}` };
  const url = `https://api.gopluslabs.io/api/v1/address_security/${encodeURIComponent(address)}?chain_id=${chainId}`;
  return cachedValue('goplus_address', `${chainId}:${String(address).toLowerCase()}`, async () => {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let response;
    try {
      response = await fetchImpl(url, { signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
    if (!response.ok) return { ok: false, reason: `GoPlus address security HTTP ${response.status}` };
    const body = await response.json();
    if (body?.code !== 1 || !body?.result) return { ok: false, reason: `GoPlus address security response not OK: ${body?.message ?? 'unknown'}` };
    return { ok: true, result: body.result, source: 'goplus_address_security', chainId };
  } catch (error) {
    return { ok: false, reason: `GoPlus address security unavailable: ${error instanceof Error ? error.message : 'unknown error'}` };
  }
  }, { enabled: fetchImpl === fetch });
}

export async function fetchGoPlusPhishingSite({ origin, fetchImpl = fetch } = {}) {
  if (!origin || !/^https?:\/\//i.test(origin)) return { ok: false, reason: 'origin is not an HTTP(S) URL' };
  const url = `https://api.gopluslabs.io/api/v1/phishing_site?url=${encodeURIComponent(origin)}`;
  return cachedValue('goplus_phishing', String(origin).toLowerCase(), async () => {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let response;
    try {
      response = await fetchImpl(url, { signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
    if (!response.ok) return { ok: false, reason: `GoPlus phishing-site HTTP ${response.status}` };
    const body = await response.json();
    if (body?.code !== 1 || !body?.result) return { ok: false, reason: `GoPlus phishing-site response not OK: ${body?.message ?? 'unknown'}` };
    return { ok: true, result: body.result, source: 'goplus_phishing_site' };
  } catch (error) {
    return { ok: false, reason: `GoPlus phishing-site unavailable: ${error instanceof Error ? error.message : 'unknown error'}` };
  }
  }, { enabled: fetchImpl === fetch });
}
