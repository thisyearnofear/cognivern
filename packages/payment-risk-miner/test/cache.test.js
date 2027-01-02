import test from 'node:test';
import assert from 'node:assert/strict';
import { cachedValue, clearCaches, cacheStats } from '../src/cache.js';

test('cachedValue reuses fresh successful evidence', async () => {
  clearCaches();
  let calls = 0;
  const produce = async () => {
    calls += 1;
    return { ok: true, value: calls };
  };
  const first = await cachedValue('unit', 'key', produce);
  const second = await cachedValue('unit', 'key', produce);
  assert.equal(first.value, 1);
  assert.equal(second.value, 1);
  assert.equal(calls, 1);
  assert.equal(cacheStats().unit.hits, 1);
  clearCaches();
});

test('cachedValue negative-caches explicit unavailable evidence briefly', async () => {
  clearCaches();
  let calls = 0;
  const produce = async () => {
    calls += 1;
    return { ok: false, reason: 'unavailable' };
  };
  await cachedValue('unit-negative', 'key', produce, { failureTtlMs: 100 });
  await cachedValue('unit-negative', 'key', produce, { failureTtlMs: 100 });
  assert.equal(calls, 1);
  clearCaches();
});
