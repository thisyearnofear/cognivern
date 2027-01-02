import http from 'node:http';
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { analyzeSigningRiskWithEvidence, analyzeAddressPoisoning } from './index.js';
import { cacheStats } from './cache.js';

const PORT = Number(process.env.PORT ?? 8794);
const HOST = process.env.HOST ?? '127.0.0.1';
const MAX_BODY = 64 * 1024;
const RATE_LIMIT_WINDOW_MS = 1_000;
const RATE_LIMIT_MAX = 5;

function rateLimitAllows(requestTimes, key, now = Date.now()) {
  if (requestTimes.size > 5_000) requestTimes.clear();
  const recent = (requestTimes.get(key) ?? []).filter((time) => now - time < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    requestTimes.set(key, recent);
    return false;
  }
  recent.push(now);
  requestTimes.set(key, recent);
  return true;
}

function callerKey(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

function envelope(result, brief) {
  return {
    ...result,
    brief,
    answer: result.summary,
    as_of: new Date().toISOString(),
  };
}

function queryInput(req) {
  const url = new URL(req.url, 'http://localhost');
  return Object.fromEntries(url.searchParams.entries());
}

function sendText(res, status, body, contentType) {
  res.writeHead(status, {
    'content-type': contentType,
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function minerYaml(name) {
  return readFileSync(new URL(`../telegraph/${name}`, import.meta.url), 'utf8');
}

function send(res, status, body) {
  const encoded = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(encoded),
  });
  res.end(encoded);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('request body must be valid JSON'));
      }
    });
    req.on('error', reject);
  });
}

export function createPaymentRiskServer() {
  const requestTimes = new Map();
  return http.createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/health') {
        send(res, 200, {
          ok: true,
          service: 'cognivern-payment-risk-miner-poc',
          endpoints: ['/signing-risk', '/address-poisoning'],
          manifests: ['/cognivern-signing-risk.yaml', '/cognivern-address-poisoning.yaml'],
          evidence_cache: cacheStats(),
        });
        return;
      }
      const pathname = new URL(req.url, 'http://localhost').pathname;
      if (req.method === 'GET' && (pathname === '/cognivern-signing-risk.yaml' || pathname === '/cognivern-address-poisoning.yaml')) {
        sendText(res, 200, minerYaml(pathname.slice(1)), 'text/yaml; charset=utf-8');
        return;
      }
      if ((req.method === 'POST' || req.method === 'GET') && pathname === '/signing-risk') {
        if (!rateLimitAllows(requestTimes, `signing:${callerKey(req)}`)) {
          send(res, 429, { error: 'rate_limited', message: 'Signing-risk calls are limited to 5 requests per second per caller.' });
          return;
        }
        const input = req.method === 'POST' ? await readJson(req) : queryInput(req);
        if (typeof input.payload !== 'string' || !input.payload.trim() || typeof input.chain !== 'string' || !input.chain.trim()) {
          send(res, 400, { error: 'missing_input', message: 'Pass non-empty payload and chain strings.' });
          return;
        }
        const result = await analyzeSigningRiskWithEvidence(input);
        send(res, 200, envelope(result, `${result.recommendation} · ${result.risk_level}`));
        return;
      }
      if ((req.method === 'POST' || req.method === 'GET') && pathname === '/address-poisoning') {
        if (!rateLimitAllows(requestTimes, `poisoning:${callerKey(req)}`)) {
          send(res, 429, { error: 'rate_limited', message: 'Address-poisoning calls are limited to 5 requests per second per caller.' });
          return;
        }
        const input = req.method === 'POST' ? await readJson(req) : queryInput(req);
        if (typeof input.address !== 'string' || !input.address.trim() || typeof input.chain !== 'string' || !input.chain.trim()) {
          send(res, 400, { error: 'missing_input', message: 'Pass non-empty address and chain strings.' });
          return;
        }
        const result = await analyzeAddressPoisoning(input);
        const negativeBrief = result.signals?.some((item) => ['exact_address_match', 'address_differs_from_intended', 'subject_exact_counterparty_match'].includes(item.code))
          ? 'not poisoned'
          : 'not poisoned / insufficient evidence';
        send(res, 200, envelope(result, result.poisoned ? 'poisoned' : negativeBrief));
        return;
      }
      send(res, 404, { error: 'not found' });
    } catch (error) {
      send(res, 400, { error: error instanceof Error ? error.message : 'bad request' });
    }
  });
}

function isDirectEntrypoint() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

export function startPaymentRiskServer() {
  return createPaymentRiskServer().listen(PORT, HOST, () => {
    console.log(`payment-risk miner proof of concept listening on ${HOST}:${PORT}`);
  });
}

if (isDirectEntrypoint()) {
  startPaymentRiskServer();
}
