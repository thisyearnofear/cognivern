import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSigningRiskWithEvidence } from '../src/signingRiskAnalysis.js';

const spender = '0x1111111111111111111111111111111111111111';
const spenderWord = spender.slice(2).padStart(64, '0');
const boundedApprovalPayload = JSON.stringify({
  to: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  data: `0x095ea7b3${spenderWord}${1000000n.toString(16).padStart(64, '0')}`,
  value: 0,
});

function mockGoPlus({ addressFlags = {}, phishingSite = 0, fail = false } = {}) {
  return async (url) => {
    if (fail) return { ok: false, status: 503, json: async () => ({}) };
    const text = String(url);
    if (text.includes('phishing_site')) {
      return { ok: true, json: async () => ({ code: 1, message: 'OK', result: { phishing_site: phishingSite, website_contract_security: [] } }) };
    }
    const address = decodeURIComponent(text.match(/address_security\/([^?]+)/)?.[1] ?? '').toLowerCase();
    return {
      ok: true,
      json: async () => ({
        code: 1,
        message: 'ok',
        result: {
          cybercrime: '0',
          money_laundering: '0',
          phishing_activities: '0',
          stealing_attack: '0',
          sanctioned: '0',
          mixer: '0',
          blacklist_doubt: '0',
          honeypot_related_address: '0',
          contract_address: '0',
          data_source: '',
          ...(addressFlags[address] ?? {}),
        },
      }),
    };
  };
}

test('GoPlus critical spender flags escalate signing risk to reject', async () => {
  const result = await analyzeSigningRiskWithEvidence(
    { payload: boundedApprovalPayload, chain: 'ethereum' },
    {
      fetchImpl: mockGoPlus({
        addressFlags: {
          [spender]: { phishing_activities: '1' },
        },
      }),
    },
  );
  assert.equal(result.recommendation, 'reject');
  assert.equal(result.risk_level, 'CRITICAL');
  assert.ok(result.signals.some((item) => item.code === 'goplus_address_risk_flags'));
});

test('GoPlus phishing origin escalates even a plain message', async () => {
  const result = await analyzeSigningRiskWithEvidence(
    { payload: 'Sign in to Example App. Nonce: 123.', chain: 'ethereum', origin: 'https://evil.example' },
    { fetchImpl: mockGoPlus({ phishingSite: 1 }) },
  );
  assert.equal(result.recommendation, 'reject');
  assert.equal(result.risk_level, 'CRITICAL');
  assert.ok(result.signals.some((item) => item.code === 'goplus_phishing_site_detected'));
});

test('unavailable GoPlus evidence is explicit and not treated as clean', async () => {
  const result = await analyzeSigningRiskWithEvidence(
    { payload: boundedApprovalPayload, chain: 'ethereum' },
    { fetchImpl: mockGoPlus({ fail: true }) },
  );
  assert.equal(result.recommendation, 'caution');
  assert.equal(result.risk_level, 'HIGH');
  assert.ok(result.signals.some((item) => item.code === 'goplus_address_source_unavailable'));
  assert.match(result.summary, /not treated as clean/i);
  assert.match(result.next_action, /evidence as incomplete/i);
});
