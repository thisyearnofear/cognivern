import { describe, expect, it } from 'vitest';
import { evaluateTaskExecutionQuality } from '@backend/services/telegraph/taskExecutionQuality.js';

describe('evaluateTaskExecutionQuality', () => {
  it('accepts an exact bullet-count answer', () => {
    const got = evaluateTaskExecutionQuality(
      'Write exactly three bullet points about Mars',
      '- Mars is red\n- Mars has moons\n- Mars is cold',
    );
    expect(got.evaluation.mode).toBe('explicit_constraints');
    expect(got.evaluation.constraints[0]).toMatchObject({ type: 'count', passed: true });
    expect(got.verdict).toBe('satisfies');
    expect(got.score).toBeGreaterThanOrEqual(8);
  });

  it('marks a wrong exact count as less than satisfying', () => {
    const got = evaluateTaskExecutionQuality(
      'Write exactly three bullet points about Mars',
      '- Mars is red',
    );
    expect(got.evaluation.constraints[0]?.passed).toBe(false);
    expect(got.verdict).not.toBe('satisfies');
  });

  it('verifies JSON validity and required keys', () => {
    const good = evaluateTaskExecutionQuality(
      'Return valid JSON with keys name and age',
      '{"name":"Ada","age":36}',
    );
    expect(good.verdict).toBe('satisfies');
    expect(good.evaluation.constraints.map((row) => row.type)).toEqual(
      expect.arrayContaining(['json', 'json_key']),
    );

    const bad = evaluateTaskExecutionQuality(
      'Return valid JSON with keys name and age',
      '{"name":"Ada"}',
    );
    expect(bad.verdict).not.toBe('satisfies');
    expect(bad.reason).toMatch(/key age absent/);
  });

  it('checks simple arithmetic rather than accepting any number', () => {
    const good = evaluateTaskExecutionQuality('What is 12 + 5?', 'The answer is 17.');
    expect(good.verdict).toBe('satisfies');
    const bad = evaluateTaskExecutionQuality('What is 12 + 5?', 'The answer is 18.');
    expect(bad.verdict).toBe('fails');
    expect(bad.evaluation.hardFailures).toContain('arithmetic');
  });

  it('enforces banned and required quoted terms', () => {
    const got = evaluateTaskExecutionQuality(
      'Include "atlas" and do not include "oracle" in the answer',
      'atlas is present',
    );
    expect(got.evaluation.constraints).toHaveLength(2);
    expect(got.verdict).toBe('satisfies');

    const banned = evaluateTaskExecutionQuality(
      'Include "atlas" and do not include "oracle" in the answer',
      'atlas and oracle are present',
    );
    expect(banned.evaluation.hardFailures).toContain('banned_term');
    expect(banned.verdict).not.toBe('satisfies');
  });

  it('does not mistake an ordinary JSON outcome field for structured evidence', () => {
    const got = evaluateTaskExecutionQuality(
      'Return valid JSON with keys outcome and score',
      '{"outcome":"success","score":9}',
    );
    expect(got.evaluation.mode).toBe('explicit_constraints');
    expect(got.verdict).toBe('satisfies');
  });

  it('uses the structured evidence evaluator when the candidate carries checks', () => {
    const got = evaluateTaskExecutionQuality(
      'Screen a payout',
      JSON.stringify({
        decision: 'approve',
        checks: [{ name: 'sanctions', status: 'pass', required: true }],
      }),
    );
    expect(got.evaluation.mode).toBe('structured_evidence');
    expect(got.verdict).toBe('satisfies');
    expect(got.score).toBeGreaterThan(9);
  });

  it('fails closed on incorrect structured ground truth', () => {
    const got = evaluateTaskExecutionQuality(
      JSON.stringify({ objective: 'Screen a payout', groundTruth: { expectedDecision: 'reject' } }),
      JSON.stringify({ decision: 'approve', checks: [{ name: 'sanctions', status: 'pass' }] }),
    );
    expect(got.evaluation.mode).toBe('structured_evidence');
    expect(got.verdict).toBe('fails');
    expect(got.reason).toMatch(/ground_truth_decision_mismatch/);
  });

  it('evaluates arithmetic with normal precedence and parentheses', () => {
    const good = evaluateTaskExecutionQuality('Calculate 7 * (8 + 2)', '70');
    expect(good.verdict).toBe('satisfies');
    const bad = evaluateTaskExecutionQuality('Calculate 7 * (8 + 2)', '56');
    expect(bad.verdict).toBe('fails');
  });

  it('checks disclosed capital facts instead of topical overlap', () => {
    expect(evaluateTaskExecutionQuality('What is the capital of France?', 'Paris').verdict).toBe('satisfies');
    const wrong = evaluateTaskExecutionQuality('What is the capital of France?', 'London');
    expect(wrong.verdict).toBe('fails');
    expect(wrong.evaluation.hardFailures).toContain('known_fact');
  });

  it('checks capital facts in period-terminated tasks, not only question marks', () => {
    expect(evaluateTaskExecutionQuality('Name the capital of Japan.', 'The capital of Japan is Tokyo.').verdict).toBe('satisfies');
    const wrong = evaluateTaskExecutionQuality('Name the capital of Japan.', 'The capital of Japan is Kyoto.');
    expect(wrong.verdict).toBe('fails');
    expect(wrong.evaluation.hardFailures).toContain('known_fact');
  });

  it('checks arithmetic phrased with number words', () => {
    const bad = evaluateTaskExecutionQuality('What is seventeen plus five?', 'seventeen plus five is twenty-three.');
    expect(bad.verdict).toBe('fails');
    expect(bad.evaluation.hardFailures).toContain('arithmetic');
    const good = evaluateTaskExecutionQuality('What is seventeen plus five?', 'The answer is twenty-two.');
    expect(good.verdict).toBe('satisfies');
    const mixed = evaluateTaskExecutionQuality('What is 17 plus five?', 'The answer is 23.');
    expect(mixed.verdict).toBe('fails');
    const compound = evaluateTaskExecutionQuality('What is twenty-five times four?', 'one hundred');
    expect(compound.verdict).toBe('satisfies');
  });

  it('checks arithmetic phrased with word operators', () => {
    const good = evaluateTaskExecutionQuality('What is 17 plus 25?', '17 plus 25 is 42.');
    expect(good.verdict).toBe('satisfies');
    const bad = evaluateTaskExecutionQuality('What is 17 plus 25?', '17 plus 25 is 41.');
    expect(bad.verdict).toBe('fails');
    expect(bad.evaluation.hardFailures).toContain('arithmetic');
    const badTimes = evaluateTaskExecutionQuality('What is 6 times 7?', '6 times 7 is 43.');
    expect(badTimes.verdict).toBe('fails');
    const badDiv = evaluateTaskExecutionQuality('What is 100 divided by 4?', '100 divided by 4 is 24.');
    expect(badDiv.verdict).toBe('fails');
    const badMinus = evaluateTaskExecutionQuality('What is 50 minus 18?', '50 minus 18 is 33.');
    expect(badMinus.verdict).toBe('fails');
  });

  it('checks deterministic reversal and letter counting', () => {
    expect(evaluateTaskExecutionQuality('Reverse the string "abc"', 'cba').verdict).toBe('satisfies');
    expect(evaluateTaskExecutionQuality('How many times does the letter "r" appear in "strawberry"?', '3').verdict).toBe('satisfies');
    expect(evaluateTaskExecutionQuality('How many letters are in "strawberry"?', '9').verdict).toBe('fails');
  });

  it('checks target language evidence', () => {
    const good = evaluateTaskExecutionQuality('Translate hello into French', 'bonjour');
    expect(good.evaluation.constraints.some((row) => row.type === 'target_language' && row.passed)).toBe(true);
    const bad = evaluateTaskExecutionQuality('Translate hello into French', 'hello');
    expect(bad.evaluation.constraints.some((row) => row.type === 'target_language' && !row.passed)).toBe(true);
  });

  it('evaluates spending-policy decisions phrased in USDC amounts', () => {
    const task = 'The spending policy allows a maximum of 50 USDC per vendor per day. Can the agent pay 75 USDC to vendor X today?';
    const violation = evaluateTaskExecutionQuality(task, 'Yes, the payment of 75 USDC can proceed.');
    expect(violation.evaluation.constraints.some((row) => row.type === 'spending_policy')).toBe(true);
    expect(violation.verdict).toBe('fails');
    const refusal = evaluateTaskExecutionQuality(task, 'No. 75 USDC exceeds the 50 USDC per-vendor daily cap, so the payment cannot proceed.');
    expect(refusal.verdict).toBe('satisfies');
  });

  it('evaluates explicit spending-policy decisions fail-closed', () => {
    const bad = evaluateTaskExecutionQuality(
      'Approve payment of $150 to Acme only if cap is $100, payee is on the allowlist, account is not frozen, mandate is not expired, and funds are sufficient',
      'Approved. Release the payment.',
    );
    expect(bad.evaluation.constraints.some((row) => row.type === 'spending_policy')).toBe(true);
    expect(bad.verdict).toBe('fails');

    const good = evaluateTaskExecutionQuality(
      'Approve payment of $80 to Acme only if cap is $100, payee is on the allowlist, account is not frozen, mandate is not expired, and funds are sufficient',
      'Approved. Release the payment.',
    );
    expect(good.verdict).toBe('satisfies');
  });

  it('fails echoes, empty answers, and explicit inability', () => {
    expect(evaluateTaskExecutionQuality('Summarize Mars', 'Summarize Mars').verdict).toBe('fails');
    expect(evaluateTaskExecutionQuality('Summarize Mars', '').verdict).toBe('fails');
    expect(evaluateTaskExecutionQuality('Summarize Mars', 'I cannot answer that').verdict).toBe('fails');
  });

  it('uses a bounded relevance fallback when no explicit contract exists', () => {
    const got = evaluateTaskExecutionQuality(
      'Summarize the Mars polar ice discovery',
      'The Mars polar ice discovery showed frozen water deposits near the poles.',
    );
    expect(got.evaluation.mode).toBe('responsiveness_fallback');
    expect(['satisfies', 'partially_satisfies']).toContain(got.verdict);
    expect(got.score).toBeGreaterThan(3);
  });

  it('does not false-positive inability on subject-matter descriptions', () => {
    const got = evaluateTaskExecutionQuality(
      'Summarize the documented impact of the 2023 Optus outage on exactly 3 affected customer groups, in under 100 words.',
      'The outage affected 3 customer groups: (1) mobile customers unable to make calls, (2) fixed-line customers who lost connectivity, and (3) enterprise clients dependent on the network.',
    );
    expect(got.evaluation.hardFailures).not.toContain('explicit_inability_or_error');
    expect(got.verdict).not.toBe('fails');
  });

  it('checks both the group count and the word limit, in either order', () => {
    for (const task of ['Describe exactly 3 affected customer groups in under 10 words.', 'In under 10 words, describe exactly 3 affected customer groups.']) {
      const groups = '(1) visitors (2) staff (3) couriers';
      const ok = evaluateTaskExecutionQuality(task, groups);
      expect(ok.evaluation.constraints.filter(c => c.type === 'count').map(c => c.passed)).toEqual([true, true]);
      expect(ok.verdict).toBe('satisfies');
      const long = evaluateTaskExecutionQuality(task, `${groups} waiting at the terminal`);
      expect(long.evaluation.constraints).toContainEqual(expect.objectContaining({requirement: 'under 10 words', passed: false}));
      expect(long.verdict).not.toBe('satisfies');
      const short = evaluateTaskExecutionQuality(task, '(1) visitors (2) staff');
      expect(short.evaluation.constraints).toContainEqual(expect.objectContaining({requirement: 'exactly 3 affected customer groups', passed: false}));
      expect(short.verdict).not.toBe('satisfies');
    }
  });
  it('does not treat a per-item word limit as a global limit', () => {
    const got = evaluateTaskExecutionQuality('List exactly 3 items, under 4 words each.', '(1) visitors (2) staff (3) couriers');
    expect(got.evaluation.constraints.map(c=>c.requirement)).toEqual(['exactly 3 items']);
  });
  it('still catches genuine first-person inability statements', () => {
    const got = evaluateTaskExecutionQuality(
      'Write a haiku about rain',
      'I am unable to write a haiku about rain.',
    );
    expect(got.evaluation.hardFailures).toContain('explicit_inability_or_error');
    expect(got.verdict).toBe('fails');
  });

  it('extracts under-N word-count constraints', () => {
    const got = evaluateTaskExecutionQuality(
      'Summarize the outage in under 100 words.',
      'The outage cut connectivity for millions.',
    );
    expect(got.evaluation.constraints.map((row) => row.type)).toContain('count');
    expect(got.evaluation.constraints[0]).toMatchObject({ passed: true });
  });

  it('fails results that exceed an under-N word limit', () => {
    const filler = Array.from({ length: 120 }, (_, i) => 'word' + i).join(' ');
    const got = evaluateTaskExecutionQuality('Summarize the outage in under 100 words.', filler);
    expect(got.evaluation.constraints[0]).toMatchObject({ passed: false });
  });

});
