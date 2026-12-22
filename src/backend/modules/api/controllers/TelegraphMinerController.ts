import type { Request, Response } from 'express';
import { evaluateTaskExecutionQuality } from '@backend/services/telegraph/taskExecutionQuality.js';

const MAX_CANONICAL_BYTES = 8192;
const DEFAULT_BASE_URL = 'https://api.cognivern.persidian.com';

const RATE_LIMIT_WINDOW_MS = 1_000;
const RATE_LIMIT_MAX = 2;
const requestTimes = new Map<string, number[]>();

function rateLimitAllows(key: string, now = Date.now()): boolean {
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

function byteLength(value: string): number {
  return Buffer.byteLength(value, 'utf8');
}

function minerBaseUrl(): string {
  return (process.env.COGNIVERN_PUBLIC_API_URL || DEFAULT_BASE_URL).replace(/\/$/, '');
}

/**
 * Public canonical miner surface. It is deliberately deterministic and small:
 * no workspace state, database reads, model calls, paid upstreams, or secrets.
 */
export class TelegraphMinerController {
  async taskExecutionQuality(req: Request, res: Response): Promise<void> {
    const callerKey = req.ip || req.socket?.remoteAddress || 'unknown';
    if (!rateLimitAllows(`teq:${callerKey}`)) {
      res.status(429).json({
        error: 'rate_limited',
        message: `Canonical miner calls are limited to ${RATE_LIMIT_MAX} requests per second per caller.`,
      });
      return;
    }

    const input = req.method === 'POST' ? req.body ?? {} : req.query;
    const task = typeof input.task === 'string' ? input.task.trim() : '';
    const result = typeof input.result === 'string' ? input.result.trim() : '';

    if (!task || !result) {
      res.status(400).json({
        error: 'missing_input',
        message: 'Pass non-empty task and result strings.',
      });
      return;
    }
    if (byteLength(task) > MAX_CANONICAL_BYTES || byteLength(result) > MAX_CANONICAL_BYTES) {
      res.status(400).json({
        error: 'input_too_long',
        message: `TASK_EXECUTION_QUALITY inputs are limited to ${MAX_CANONICAL_BYTES} bytes each.`,
      });
      return;
    }

    const started = Date.now();
    const quality = evaluateTaskExecutionQuality(task, result);
    res.json({
      task: quality.task,
      result: quality.result,
      verdict: quality.verdict,
      reason: quality.reason,
      score: quality.score,
      evaluation: quality.evaluation,
      limitations: quality.limitations,
      latency_ms: Date.now() - started,
      as_of: new Date().toISOString(),
    });
  }

  async minerYaml(_req: Request, res: Response): Promise<void> {
    const baseUrl = minerBaseUrl();
    res.type('text/yaml').send(`version: "1"
kind: miner
slug: cognivern-task-quality
protocol: generic
name: Cognivern Task Execution Quality
description: >
  Deterministic task-result verification for TASK_EXECUTION_QUALITY_GENERAL.
  Checks explicit machine-testable requirements, count/format/term constraints,
  simple arithmetic, ordering, target-language evidence, disclosed capital facts,
  deterministic string/count transforms and spending-policy decisions, plus
  Cognivern structured evidence fields when supplied. Missing
  or unverifiable evidence is held down rather than
  treated as completion. No API key, model call, paid upstream, or workspace
  state is required.
base_url: ${baseUrl}

auth:
  type: none

docs:
  website: https://cognivern.persidian.com
  repository: https://github.com/thisyearnofear/cognivern
  documentation: ${baseUrl}/api/docs/openapi.json

rate_limit_per_sec: 2
cache_ttl_sec: 0
circuit_threshold: 5
circuit_cooldown_seconds: 30

limitations:
  - code: DETERMINISTIC_SCOPE
    message: Explicit machine-checkable requirements, disclosed capital facts, deterministic transforms and disclosed structured evidence are verified; other external factual truth and undisclosed context are not independently inferred.
  - code: INPUT_SIZE_LIMIT
    message: Each of task and result is limited to 8192 bytes; longer inputs are rejected with input_too_long rather than truncated, because truncation would corrupt verdicts.

errors:
  message_path: message
  code_path: error

endpoints:
  - path: /api/telegraph-miner/task-execution-quality
    external_path: /api/telegraph-miner/task-execution-quality
    method: GET
    description: >
      Judge whether the supplied result satisfies the supplied task. Pass both
      canonical strings verbatim. The response exposes verdict, reason, score,
      machine-checkable constraints, and explicit verification limitations.
    intents: [TASK_EXECUTION_QUALITY_GENERAL]
    params:
      query:
        required:
          - name: task
            type: string
            intents: [TASK_EXECUTION_QUALITY_GENERAL]
            description: The complete task or requirement, verbatim.
          - name: result
            type: string
            intents: [TASK_EXECUTION_QUALITY_GENERAL]
            description: The candidate result or claimed outcome, verbatim.

input_schema:
  type: object
  required: [task, result]
  properties:
    task:
      type: string
      maxLength: 8192
    result:
      type: string
      maxLength: 8192

output_schema:
  type: object
  required: [task, result, verdict, reason, score]
  properties:
    task:
      type: string
    result:
      type: string
    verdict:
      type: string
      enum: [satisfies, partially_satisfies, fails]
    reason:
      type: string
    score:
      type: number
      minimum: 0
      maximum: 10
    evaluation:
      type: object
    limitations:
      type: array
      items:
        type: string
    as_of:
      type: string

semantics:
  signal_mapping:
    label_field: verdict
    reason_field: reason
  supported_intents: [TASK_EXECUTION_QUALITY_GENERAL]

intent_mapping:
  TASK_EXECUTION_QUALITY_GENERAL:
    endpoint: /api/telegraph-miner/task-execution-quality
    input:
      task:
        from: task
      result:
        from: result
    output:
      verdict:
        path: verdict
      reason:
        path: reason
      score:
        path: score
        unit: score (0-10)
`);
  }

  async health(_req: Request, res: Response): Promise<void> {
    res.json({
      status: 'ok',
      miner: 'cognivern-task-quality',
      intents: ['TASK_EXECUTION_QUALITY_GENERAL'],
      mode: 'deterministic_local_no_workspace_state',
      time: new Date().toISOString(),
    });
  }
}
