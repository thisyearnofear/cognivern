import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSigningRisk } from '../src/signingRisk.js';

const spender = '0x1111111111111111111111111111111111111111';
const spenderWord = spender.slice(2).padStart(64, '0');
const uintMaxWord = 'f'.repeat(64);

function calldata(selector, words = []) {
  return `0x${selector}${words.join('')}`;
}

test('rejects unlimited ERC-20 approvals as critical', () => {
  const payload = JSON.stringify({
    to: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    data: calldata('095ea7b3', [spenderWord, uintMaxWord]),
    value: 0,
  });
  const result = analyzeSigningRisk({ payload, chain: 'ethereum' });
  assert.equal(result.recommendation, 'reject');
  assert.equal(result.risk_level, 'CRITICAL');
  assert.ok(result.signals.some((item) => item.code === 'token_allowance_grant'));
});

test('warns rather than rejects a bounded ERC-20 approval', () => {
  const payload = JSON.stringify({
    to: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    data: calldata('095ea7b3', [spenderWord, 1000000n.toString(16).padStart(64, '0')]),
    value: 0,
  });
  const result = analyzeSigningRisk({ payload, chain: 'base' });
  assert.equal(result.recommendation, 'caution');
  assert.equal(result.risk_level, 'HIGH');
});

test('rejects approval-for-all grants', () => {
  const payload = JSON.stringify({
    to: '0x2222222222222222222222222222222222222222',
    data: calldata('a22cb465', [spenderWord, '1'.padStart(64, '0')]),
  });
  const result = analyzeSigningRisk({ payload, chain: 'ethereum' });
  assert.equal(result.recommendation, 'reject');
  assert.equal(result.risk_level, 'CRITICAL');
  assert.ok(result.signals.some((item) => item.code === 'approval_for_all_grant'));
});

test('rejects blind hash signing', () => {
  const result = analyzeSigningRisk({
    payload: `0x${'ab'.repeat(32)}`,
    chain: 'ethereum',
  });
  assert.equal(result.recommendation, 'reject');
  assert.equal(result.risk_level, 'CRITICAL');
  assert.ok(result.signals.some((item) => item.code === 'blind_hash_signing'));
});

test('classifies EIP-712 permit typed data', () => {
  const payload = JSON.stringify({
    types: {
      EIP712Domain: [],
      Permit: [],
    },
    primaryType: 'Permit',
    domain: {},
    message: {
      owner: '0x3333333333333333333333333333333333333333',
      spender,
      value: '1000000',
      nonce: '0',
      deadline: '1893456000',
    },
  });
  const result = analyzeSigningRisk({ payload, chain: 'ethereum' });
  assert.equal(result.recommendation, 'caution');
  assert.equal(result.risk_level, 'HIGH');
  assert.ok(result.signals.some((item) => item.code === 'token_permit_typed_data'));
});

test('treats plain sign-in text without dangerous language as low risk', () => {
  const result = analyzeSigningRisk({
    payload: 'Sign in to Example App. Nonce: 123456. This request will not trigger a blockchain transaction.',
    chain: 'ethereum',
    origin: 'https://example.com',
  });
  assert.equal(result.recommendation, 'sign');
  assert.equal(result.risk_level, 'LOW');
});

test('unknown contract calldata is caution not approval', () => {
  const payload = JSON.stringify({
    to: '0x2222222222222222222222222222222222222222',
    data: '0xdeadbeef',
  });
  const result = analyzeSigningRisk({ payload, chain: 'ethereum' });
  assert.equal(result.recommendation, 'caution');
  assert.equal(result.risk_level, 'MEDIUM');
});

test('detects nested Permit2-style large allowances', () => {
  const payload = JSON.stringify({
    types: { PermitSingle: [] },
    primaryType: 'PermitSingle',
    domain: {},
    message: {
      details: {
        token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        amount: '340282366920938463463374607431768211456',
        expiration: '1893456000',
        nonce: '0',
      },
      spender,
      sigDeadline: '1893456000',
    },
  });
  const result = analyzeSigningRisk({ payload, chain: 'ethereum' });
  assert.equal(result.recommendation, 'reject');
  assert.equal(result.risk_level, 'CRITICAL');
  assert.ok(result.signals.some((item) => item.code === 'token_permit_typed_data'));
});

test('rejects zero-priced marketplace order components', () => {
  const payload = JSON.stringify({
    types: { OrderComponents: [] },
    primaryType: 'OrderComponents',
    domain: {},
    message: {
      offerer: '0x3333333333333333333333333333333333333333',
      offer: [{ itemType: '2', token: '0x4444444444444444444444444444444444444444', identifierOrCriteria: '1', startAmount: '1', endAmount: '1' }],
      consideration: [{ itemType: '0', token: '0x0000000000000000000000000000000000000000', identifierOrCriteria: '0', startAmount: '0', endAmount: '0', recipient: spender }],
    },
  });
  const result = analyzeSigningRisk({ payload, chain: 'ethereum' });
  assert.equal(result.recommendation, 'reject');
  assert.equal(result.risk_level, 'CRITICAL');
  assert.ok(result.signals.some((item) => item.code === 'zero_priced_asset_order'));
});

test('accepts direct object payloads for local adapter use', () => {
  const result = analyzeSigningRisk({
    payload: { to: spender, data: '0x' },
    chain: 'base',
  });
  assert.equal(result.recommendation, 'sign');
});
