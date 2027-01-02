const namespaces = new Map();

function namespaceState(namespace) {
  if (!namespaces.has(namespace)) {
    namespaces.set(namespace, {
      entries: new Map(),
      inflight: new Map(),
      stats: { hits: 0, misses: 0, shared: 0, expired: 0 },
    });
  }
  return namespaces.get(namespace);
}

export async function cachedValue(namespace, key, produce, {
  enabled = true,
  successTtlMs = 5 * 60 * 1000,
  failureTtlMs = 15 * 1000,
} = {}) {
  if (!enabled) return produce();
  const state = namespaceState(namespace);
  const now = Date.now();
  const existing = state.entries.get(key);
  if (existing && existing.expiresAt > now) {
    state.stats.hits += 1;
    return existing.value;
  }
  if (existing) {
    state.entries.delete(key);
    state.stats.expired += 1;
  }
  if (state.inflight.has(key)) {
    state.stats.shared += 1;
    return state.inflight.get(key);
  }
  state.stats.misses += 1;
  const promise = Promise.resolve()
    .then(produce)
    .then((value) => {
      const ttl = value?.ok === false ? failureTtlMs : successTtlMs;
      state.entries.set(key, { value, expiresAt: Date.now() + ttl });
      return value;
    })
    .finally(() => {
      state.inflight.delete(key);
    });
  state.inflight.set(key, promise);
  return promise;
}

export function cacheStats() {
  const out = {};
  for (const [namespace, state] of namespaces) {
    out[namespace] = {
      ...state.stats,
      entries: state.entries.size,
      inflight: state.inflight.size,
    };
  }
  return out;
}

export function clearCaches() {
  namespaces.clear();
}
