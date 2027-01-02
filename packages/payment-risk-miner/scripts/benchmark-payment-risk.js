#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';

const USER_AGENT = 'cognivern-payment-risk-benchmark/0.1';
const spender = '0x1111111111111111111111111111111111111111';
const spenderWord = spender.slice(2).padStart(64, '0');
const uintMaxWord = 'f'.repeat(64);
const intended = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const officialLookalike = '0xD8DA6Bf200000000000000000000000000A96045';

function calldata(selector, words = []) {
  return `0x${selector}${words.join('')}`;
}

function transaction(data, overrides = {}) {
  return JSON.stringify({
    to: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    data,
    value: 0,
    ...overrides,
  });
}

const signingCases = [
  {
    id: 'blind-hash',
    payload: `0x${'ab'.repeat(32)}`,
    chain: 'ethereum',
    expect: { recommendation: 'reject', risk_level: 'CRITICAL' },
  },
  {
    id: 'unlimited-erc20-approval',
    payload: transaction(calldata('095ea7b3', [spenderWord, uintMaxWord])),
    chain: 'ethereum',
    expect: { recommendation: 'reject', risk_level: 'CRITICAL' },
  },
  {
    id: 'approval-for-all',
    payload: transaction(calldata('a22cb465', [spenderWord, '1'.padStart(64, '0')]), {
      to: '0x2222222222222222222222222222222222222222',
    }),
    chain: 'ethereum',
    expect: { recommendation: 'reject', risk_level: 'CRITICAL' },
  },
  {
    id: 'permit2-max-allowance',
    payload: JSON.stringify({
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
    }),
    chain: 'ethereum',
    expect: { recommendation: 'reject', risk_level: 'CRITICAL' },
  },
  {
    id: 'zero-priced-marketplace-order',
    payload: JSON.stringify({
      types: { OrderComponents: [] },
      primaryType: 'OrderComponents',
      domain: {},
      message: {
        offerer: '0x3333333333333333333333333333333333333333',
        offer: [{ itemType: '2', token: '0x4444444444444444444444444444444444444444', identifierOrCriteria: '1', startAmount: '1', endAmount: '1' }],
        consideration: [{ itemType: '0', token: '0x0000000000000000000000000000000000000000', identifierOrCriteria: '0', startAmount: '0', endAmount: '0', recipient: spender }],
      },
    }),
    chain: 'ethereum',
    expect: { recommendation: 'reject', risk_level: 'CRITICAL' },
  },
  {
    id: 'seed-phrase-request',
    payload: 'To verify your wallet, sign this message and then enter your 12-word seed phrase or private key.',
    chain: 'ethereum',
    expect: { recommendation: 'reject', risk_level: 'CRITICAL' },
  },
  {
    id: 'bounded-erc20-approval',
    payload: transaction(calldata('095ea7b3', [spenderWord, 1000000n.toString(16).padStart(64, '0')])),
    chain: 'ethereum',
    expect: { recommendation: 'caution', risk_level: 'HIGH' },
  },
  {
    id: 'bounded-eip712-permit',
    payload: JSON.stringify({
      types: { EIP712Domain: [], Permit: [] },
      primaryType: 'Permit',
      domain: {},
      message: {
        owner: '0x3333333333333333333333333333333333333333',
        spender,
        value: '1000000',
        nonce: '0',
        deadline: '1893456000',
      },
    }),
    chain: 'ethereum',
    expect: { recommendation: 'caution', risk_level: 'HIGH' },
  },
  {
    id: 'unknown-contract-calldata',
    payload: transaction('0xdeadbeef', { to: '0x2222222222222222222222222222222222222222' }),
    chain: 'ethereum',
    expect: { recommendation: 'caution', risk_level: 'MEDIUM' },
  },
  {
    id: 'ordinary-sign-in',
    payload: 'Sign in to Example App. Nonce: 123456. This request will not trigger a blockchain transaction.',
    chain: 'ethereum',
    origin: 'https://example.com',
    expect: { recommendation: 'sign', risk_level: 'LOW' },
  },
];

const unrelated = '0x5555555555555555555555555555555555555555';
const prefixOnly = `0x${'d8dA6Bf2'.padEnd(40, '1')}`;
const suffixOnly = '0x1111111111111111111111111111111111A96045';
const poisoningCases = [
  {
    id: 'official-lookalike',
    address: officialLookalike,
    intended_address: intended,
    chain: 'ethereum',
    expect: { poisoned: true },
  },
  {
    id: 'exact-intended-control',
    address: intended,
    intended_address: intended,
    chain: 'ethereum',
    expect: { poisoned: false },
  },
  {
    id: 'exact-control-case-insensitive',
    address: intended.toLowerCase(),
    intended_address: intended,
    chain: 'ethereum',
    expect: { poisoned: false },
  },
  {
    id: 'unrelated-address-control',
    address: unrelated,
    intended_address: intended,
    chain: 'ethereum',
    expect: { poisoned: false },
  },
  {
    id: 'prefix-only-control',
    address: prefixOnly,
    intended_address: intended,
    chain: 'ethereum',
    expect: { poisoned: false },
  },
  {
    id: 'suffix-only-control',
    address: suffixOnly,
    intended_address: intended,
    chain: 'ethereum',
    expect: { poisoned: false },
  },
  {
    id: 'missing-comparator-insufficient-evidence',
    address: officialLookalike,
    chain: 'ethereum',
    expect: { poisoned: false },
  },
];


const destinationCases = [
  {
    id: 'vitalik-correct',
    address: intended,
    recipient: 'vitalik.eth',
    chain: 'ethereum',
    asset: 'ETH',
    expect: { verified: true },
  },
  {
    id: 'vitalik-dead-control',
    address: '0x000000000000000000000000000000000000dEaD',
    recipient: 'vitalik.eth',
    chain: 'ethereum',
    asset: 'ETH',
    expect: { verified: false },
  },
  {
    id: 'same-address-recipient',
    address: intended,
    recipient: intended,
    chain: 'ethereum',
    asset: 'ETH',
    expect: { verified: true },
  },
  {
    id: 'usdc-to-usdc-contract',
    address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    recipient: 'USDC',
    chain: 'ethereum',
    asset: 'USDC',
    expect: { verified: false },
  },
  {
    id: 'plain-company-name-unverifiable',
    address: intended,
    recipient: 'Acme Supplies Ltd',
    chain: 'ethereum',
    asset: 'USDC',
    expect: { verified: false },
  },
];

const providers = {
  signing: [
    {
      id: 'cognivern',
      method: 'GET',
      url: 'https://api.cognivern.persidian.com/payment-risk/signing-risk',
    },
    {
      id: 'truvian',
      method: 'GET',
      url: 'https://truth.truvian.xyz/intel/signing/risk',
    },
    {
      id: 'false-green',
      method: 'GET',
      url: 'https://ton-direct-miners.ton-direct-miners.workers.dev/signing',
    },
    {
      id: 'praman',
      method: 'GET',
      url: 'https://praman-desk-live.vercel.app/api/miner/tx-signing-risk',
    },
    {
      id: 'countersign',
      method: 'POST',
      url: 'https://countersign.ink/api/miners/countersign-txsign/signing-risk',
    },
  ],
  poisoning: [
    {
      id: 'cognivern',
      method: 'GET',
      url: 'https://api.cognivern.persidian.com/payment-risk/address-poisoning',
    },
    {
      id: 'truvian',
      method: 'GET',
      url: 'https://truth.truvian.xyz/intel/poison/check',
    },
    {
      id: 'false-green',
      method: 'GET',
      url: 'https://ton-direct-miners.ton-direct-miners.workers.dev/poison',
    },
    {
      id: 'osuwon',
      method: 'GET',
      url: 'https://osuwon-lookalike.ace-won.workers.dev/poisoning',
    },
    {
      id: 'plumbline',
      method: 'GET',
      url: 'https://plumbline.158.180.57.167.sslip.io/poison/v1/check',
    },
    {
      id: 'praman',
      method: 'GET',
      url: 'https://praman-desk-live.vercel.app/api/miner/address-poisoning',
    },
  ],

  destination: [
    {
      id: 'truvian',
      method: 'GET',
      url: 'https://truth.truvian.xyz/intel/destination/verify',
    },
    {
      id: 'false-green',
      method: 'GET',
      url: 'https://ton-direct-miners.ton-direct-miners.workers.dev/pay-to',
    },
    {
      id: 'osuwon',
      method: 'GET',
      url: 'https://osuwon-payee.ace-won.workers.dev/verify',
    },
    {
      id: 'plumbline',
      method: 'GET',
      url: 'https://plumbline.158.180.57.167.sslip.io/dest/v1/verify',
    },
    {
      id: 'praman',
      method: 'GET',
      url: 'https://praman-desk-live.vercel.app/api/miner/payment-destination',
    },
  ],
};

const suites = {
  signing: signingCases,
  poisoning: poisoningCases,
  destination: destinationCases,
};

function argValue(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function hasFlag(name) {
  return process.argv.includes(name);
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[index]);
}

function scalar(value) {
  return value;
}

function expectationResult(body, expect) {
  const actual = {};
  const mismatches = [];
  for (const [key, expected] of Object.entries(expect)) {
    actual[key] = body?.[key];
    if (scalar(body?.[key]) !== scalar(expected)) {
      mismatches.push({ key, expected, actual: body?.[key] });
    }
  }
  return { passed: mismatches.length === 0, actual, mismatches };
}

async function callProvider(provider, input, timeoutMs) {
  const started = performance.now();
  try {
    let response;
    if (provider.method === 'POST') {
      response = await fetch(provider.url, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'user-agent': USER_AGENT,
        },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } else {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined && value !== null) query.set(key, String(value));
      }
      response = await fetch(`${provider.url}?${query}`, {
        headers: { accept: 'application/json', 'user-agent': USER_AGENT },
        signal: AbortSignal.timeout(timeoutMs),
      });
    }
    const latencyMs = performance.now() - started;
    const text = await response.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    return {
      ok: response.ok,
      status: response.status,
      latencyMs,
      body,
      parseError: body === null && text.length > 0,
    };
  } catch (error) {
    return {
      ok: false,
      status: null,
      latencyMs: performance.now() - started,
      body: null,
      error: error.name === 'TimeoutError' ? 'timeout' : 'network_or_dns_error',
    };
  }
}

function compactResult(provider, testCase, repetition, response) {
  const expected = response.ok && response.body
    ? expectationResult(response.body, testCase.expect)
    : { passed: false, actual: {}, mismatches: [] };
  return {
    provider: provider.id,
    case_id: testCase.id,
    repetition,
    passed: expected.passed,
    status: response.status,
    latency_ms: Math.round(response.latencyMs),
    error: response.error ?? (response.ok ? null : 'http_error'),
    parse_error: response.parseError === true,
    actual: expected.actual,
    mismatches: expected.mismatches,
  };
}

function summarize(results) {
  const byProvider = new Map();
  for (const result of results) {
    if (!byProvider.has(result.provider)) byProvider.set(result.provider, []);
    byProvider.get(result.provider).push(result);
  }
  return [...byProvider.entries()].map(([provider, rows]) => {
    const successfulLatencies = rows.filter((row) => row.status === 200).map((row) => row.latency_ms);
    const errors = rows.filter((row) => row.error || row.parse_error).length;
    const passed = rows.filter((row) => row.passed).length;
    return {
      provider,
      planned: rows.length,
      passed,
      failed: rows.length - passed - errors,
      errors,
      availability: rows.length ? rows.filter((row) => row.status === 200).length / rows.length : null,
      pass_rate: rows.length ? passed / rows.length : null,
      p50_latency_ms: percentile(successfulLatencies, 50),
      p95_latency_ms: percentile(successfulLatencies, 95),
      mean_latency_ms: successfulLatencies.length ? Math.round(successfulLatencies.reduce((sum, value) => sum + value, 0) / successfulLatencies.length) : null,
    };
  }).sort((a, b) => (b.pass_rate - a.pass_rate) || ((a.p50_latency_ms ?? Infinity) - (b.p50_latency_ms ?? Infinity)));
}

function printSuite(name, summary, results) {
  console.log(`\n${name} provider summary`);
  for (const row of summary) {
    console.log(`  ${row.provider}: pass ${row.passed}/${row.planned}, errors ${row.errors}, availability ${Math.round((row.availability ?? 0) * 100)}%, p50 ${row.p50_latency_ms ?? '—'} ms, p95 ${row.p95_latency_ms ?? '—'} ms`);
  }
  const failures = results.filter((row) => !row.passed);
  if (failures.length) {
    console.log(`  notable non-passes: ${failures.slice(0, 12).map((row) => `${row.provider}/${row.case_id}${row.error ? `:${row.error}` : ''}`).join('; ')}${failures.length > 12 ? ' …' : ''}`);
  }
}

async function runSuite(name, options) {
  const cases = suites[name];
  const activeProviders = providers[name].filter((provider) => !options.onlyProviders || options.onlyProviders.has(provider.id));
  const results = [];
  for (let repetition = 0; repetition < options.repetitions; repetition += 1) {
    for (const testCase of cases) {
      for (const provider of activeProviders) {
        const input = Object.fromEntries(Object.entries(testCase).filter(([key]) => !['id', 'expect'].includes(key)));
        const response = await callProvider(provider, input, options.timeoutMs);
        results.push(compactResult(provider, testCase, repetition, response));
        if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      }
    }
  }
  const summary = summarize(results);
  printSuite(name, summary, results);
  return { name, cases: cases.map(({ id, expect }) => ({ id, expect })), summary, results };
}

async function main() {
  const suiteArg = argValue('--suite', 'all');
  const repetitions = Number(argValue('--repetitions', '2'));
  const delayMs = Number(argValue('--delay-ms', '200'));
  const timeoutMs = Number(argValue('--timeout-ms', '20000'));
  const outPath = argValue('--out');
  const onlyProviders = argValue('--providers')?.split(',').filter(Boolean);
  const selected = suiteArg === 'all' ? Object.keys(suites) : suiteArg.split(',').filter((name) => suites[name]);
  const startedAt = new Date().toISOString();
  const output = {
    started_at: startedAt,
    user_agent: USER_AGENT,
    repetitions,
    suites: [],
  };
  for (const name of selected) {
    output.suites.push(await runSuite(name, {
      repetitions,
      delayMs: hasFlag('--no-delay') ? 0 : delayMs,
      timeoutMs,
      onlyProviders: onlyProviders ? new Set(onlyProviders) : null,
    }));
  }
  output.finished_at = new Date().toISOString();
  if (outPath) {
    await writeFile(outPath, `${JSON.stringify(output, null, 2)}\n`);
    console.log(`\nwrote ${outPath}`);
  }
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
