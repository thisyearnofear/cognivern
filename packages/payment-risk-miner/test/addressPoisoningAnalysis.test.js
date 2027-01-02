import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAddressPoisoning } from '../src/addressPoisoningAnalysis.js';

const wallet = '0x9999999999999999999999999999999999999999';
const intended = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const lookalike = '0xD8DA6Bf200000000000000000000000000A96045';

function mockHistory(transfers) {
  return async () => ({
    ok: true,
    json: async () => ({ status: '1', message: 'OK', result: transfers }),
  });
}

function transfer({ from, to, value }) {
  return {
    hash: `0x${'11'.repeat(32)}`,
    from,
    to,
    value,
    tokenSymbol: 'USDC',
    tokenDecimal: '6',
    contractAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    timeStamp: '1790000000',
  };
}

test('wallet history detects zero-value lookalike counterparty', async () => {
  const result = await analyzeAddressPoisoning(
    { address: lookalike, wallet, chain: 'ethereum' },
    {
      fetchImpl: mockHistory([
        transfer({ from: intended, to: wallet, value: '1000000' }),
        transfer({ from: lookalike, to: wallet, value: '0' }),
      ]),
    },
  );
  assert.equal(result.poisoned, true);
  assert.equal(result.matched_address, intended.toLowerCase());
  assert.ok(result.signals.some((item) => item.code === 'wallet_history_lookalike_counterparty'));
});

test('wallet history does not call an ordinary nonzero counterparty poisoned', async () => {
  const ordinary = '0x1111111111111111111111111111111111111111';
  const result = await analyzeAddressPoisoning(
    { address: ordinary, wallet, chain: 'ethereum' },
    {
      fetchImpl: mockHistory([
        transfer({ from: ordinary, to: wallet, value: '1000000' }),
      ]),
    },
  );
  assert.equal(result.poisoned, false);
  assert.equal(result.matched_address, ordinary);
  assert.ok(result.signals.some((item) => item.code === 'subject_exact_counterparty_match'));
});

test('wallet history unavailable is explicit rather than clean', async () => {
  const result = await analyzeAddressPoisoning(
    { address: lookalike, wallet, chain: 'ethereum' },
    { fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }) },
  );
  assert.equal(result.poisoned, false);
  assert.ok(result.signals.some((item) => item.code === 'wallet_history_unavailable'));
  assert.match(result.summary, /not treated as a clean result/i);
  assert.match(result.next_action, /do not treat the result as clean/i);
});

test('invalid subject address is a do-not-pay action rather than a clean negative', async () => {
  const result = await analyzeAddressPoisoning({ address: 'not-an-address', chain: 'ethereum' });
  assert.equal(result.poisoned, false);
  assert.match(result.summary, /insufficient evidence/i);
  assert.match(result.next_action, /do not pay/i);
});
