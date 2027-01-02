import test from 'node:test';
import assert from 'node:assert/strict';
import { compareAddressPoisoning } from '../src/addressPoisoning.js';

const intended = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const poisoningLookalike = '0xD8DA6Bf200000000000000000000000000A96045';

test('official-style poisoning lookalike is flagged', () => {
  const result = compareAddressPoisoning({
    address: poisoningLookalike,
    intended_address: intended,
    chain: 'ethereum',
  });
  assert.equal(result.poisoned, true);
  assert.equal(result.matched_address, intended.toLowerCase());
  assert.ok(result.signals.some((item) => item.code === 'lookalike_prefix_suffix_collision'));
});

test('exact intended address is not flagged', () => {
  const result = compareAddressPoisoning({
    address: intended,
    intended_address: intended,
    chain: 'ethereum',
  });
  assert.equal(result.poisoned, false);
  assert.equal(result.matched_address, intended.toLowerCase());
  assert.ok(result.signals.some((item) => item.code === 'exact_address_match'));
});

test('unrelated address is not called poisoned but remains limited evidence', () => {
  const result = compareAddressPoisoning({
    address: '0x1111111111111111111111111111111111111111',
    intended_address: intended,
    chain: 'ethereum',
  });
  assert.equal(result.poisoned, false);
  assert.match(result.summary, /not proof/i);
});

test('missing intended address returns insufficient evidence rather than assurance', () => {
  const result = compareAddressPoisoning({
    address: poisoningLookalike,
    wallet: intended,
    chain: 'ethereum',
  });
  assert.equal(result.poisoned, false);
  assert.equal(result.matched_address, null);
  assert.ok(result.signals.some((item) => item.code === 'insufficient_comparison_evidence'));
  assert.match(result.summary, /insufficient evidence/i);
});

test('invalid subject address fails closed as unassessable', () => {
  const result = compareAddressPoisoning({ address: 'not-an-address', chain: 'ethereum' });
  assert.equal(result.poisoned, false);
  assert.ok(result.signals.some((item) => item.code === 'invalid_subject_address'));
});
