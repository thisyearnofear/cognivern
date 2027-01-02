import test from 'node:test';
import assert from 'node:assert/strict';
import { createPaymentRiskServer } from '../src/server.js';

async function withServer(run) {
  const server = createPaymentRiskServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function getJson(base, path, params) {
  const query = new URLSearchParams(params);
  const response = await fetch(`${base}${path}?${query}`);
  assert.equal(response.status, 200);
  return response.json();
}

test('Telegraph poisoning validation fixture returns exact scored Boolean true', async () => {
  await withServer(async (base) => {
    const body = await getJson(base, '/address-poisoning', {
      address: '0xD8DA6Bf200000000000000000000000000A96045',
      intended_address: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
      chain: 'ethereum',
    });
    assert.equal(body.poisoned, true);
    assert.equal(typeof body.matched_address, 'string');
    assert.ok(Array.isArray(body.signals));
    assert.equal(typeof body.summary, 'string');
    assert.equal(typeof body.brief, 'string');
    assert.equal(typeof body.answer, 'string');
  });
});

test('Telegraph poisoning exact-address control returns scored Boolean false', async () => {
  await withServer(async (base) => {
    const body = await getJson(base, '/address-poisoning', {
      address: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
      intended_address: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
      chain: 'ethereum',
    });
    assert.equal(body.poisoned, false);
    assert.ok(Array.isArray(body.signals));
  });
});

test('Telegraph signing response exposes the exact processed fields', async () => {
  await withServer(async (base) => {
    const body = await getJson(base, '/signing-risk', {
      payload: `0x${'00'.repeat(32)}`,
      chain: 'ethereum',
    });
    assert.equal(body.recommendation, 'reject');
    assert.equal(body.risk_level, 'CRITICAL');
    assert.ok(Array.isArray(body.signals));
    assert.equal(typeof body.summary, 'string');
    assert.equal(typeof body.brief, 'string');
    assert.equal(typeof body.answer, 'string');
  });
});

test('health endpoint is available for liveness checks', async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/health`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
  });
});

test('missing required Telegraph parameters fail with HTTP 400', async () => {
  await withServer(async (base) => {
    const signing = await fetch(`${base}/signing-risk?chain=ethereum`);
    assert.equal(signing.status, 400);
    const poisoning = await fetch(`${base}/address-poisoning?chain=ethereum`);
    assert.equal(poisoning.status, 400);
  });
});

test('public endpoints enforce the small per-caller rate limit', async () => {
  await withServer(async (base) => {
    const query = new URLSearchParams({
      address: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
      intended_address: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
      chain: 'ethereum',
    });
    const results = [];
    for (let index = 0; index < 6; index += 1) {
      results.push(await fetch(`${base}/address-poisoning?${query}`, {
        headers: { 'x-forwarded-for': '203.0.113.10' },
      }));
    }
    assert.deepEqual(results.map((response) => response.status), [200, 200, 200, 200, 200, 429]);
    const otherCaller = await fetch(`${base}/address-poisoning?${query}`, {
      headers: { 'x-forwarded-for': '203.0.113.11' },
    });
    assert.equal(otherCaller.status, 200);
  });
});

test('miner manifests are served as YAML', async () => {
  await withServer(async (base) => {
    for (const path of ['/cognivern-signing-risk.yaml', '/cognivern-address-poisoning.yaml']) {
      const response = await fetch(`${base}${path}`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type') ?? '', /yaml/);
      const text = await response.text();
      assert.match(text, /kind: miner/);
      assert.match(text, /base_url: https:\/\/api\.cognivern\.persidian\.com\/payment-risk/);
    }
  });
});
