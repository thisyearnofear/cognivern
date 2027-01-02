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

export function routescanChainId(chain) {
  return CHAIN_IDS[String(chain ?? '').toLowerCase().replace(/^eip155:/, '')] ?? null;
}

export async function fetchRoutescanTokenTransfers({ wallet, chain, limit = 100, fetchImpl = fetch } = {}) {
  const chainId = routescanChainId(chain);
  if (!chainId) {
    return { ok: false, reason: `unsupported chain for Routescan history: ${chain}` };
  }
  const url = new URL(`https://api.routescan.io/v2/network/mainnet/evm/${chainId}/etherscan/api`);
  url.search = new URLSearchParams({
    module: 'account',
    action: 'tokentx',
    address: wallet,
    page: '1',
    offset: String(limit),
    sort: 'desc',
  }).toString();
  return cachedValue('routescan_tokentx', `${chainId}:${String(wallet).toLowerCase()}:${limit}`, async () => {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let response;
    try {
      response = await fetchImpl(url, { signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
    if (!response.ok) return { ok: false, reason: `Routescan HTTP ${response.status}` };
    const body = await response.json();
    if (body?.status !== '1' || !Array.isArray(body?.result)) {
      if (body?.message === 'No transactions found' || body?.result === 'No transactions found') {
        return { ok: true, transfers: [], source: 'routescan', chainId };
      }
      return { ok: false, reason: `Routescan response not OK: ${body?.message ?? 'unknown'}` };
    }
    return {
      ok: true,
      transfers: body.result.map((item) => ({
        hash: item.hash,
        from: item.from,
        to: item.to,
        value: item.value,
        tokenSymbol: item.tokenSymbol,
        tokenDecimal: item.tokenDecimal,
        contractAddress: item.contractAddress,
        timeStamp: item.timeStamp,
      })),
      source: 'routescan',
      chainId,
    };
  } catch (error) {
    return { ok: false, reason: `Routescan unavailable: ${error instanceof Error ? error.message : 'unknown error'}` };
  }
  }, { enabled: fetchImpl === fetch, successTtlMs: 2 * 60 * 1000 });
}
