/**
 * MCP Telegraph verification tools.
 *
 * Exposes deterministic, non-paying verification/accounting helpers as public
 * MCP-style tools. These endpoints never purchase Telegraph intelligence or
 * execute settlement; paid evaluator/miner execution must be added behind an
 * explicit approval-aware path before use.
 */

import { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { Logger } from '@backend/shared/logging/Logger.js';
import { sha256CanonicalJson } from '@backend/services/telegraph/stableJson.js';
import { verifyTelegraphEvidenceAuthenticity } from '@backend/services/telegraph/evidenceAuthenticity.js';
import { evaluateTaskResult } from '@backend/services/telegraph/taskResultEvaluator.js';
import { evaluateRiskCircuitBreaker } from '@backend/services/telegraph/riskCircuitBreaker.js';
import { buildErc8004FeedbackFromAssurance } from '@backend/services/telegraph/erc8004AssuranceBridge.js';
import { getEvidenceSignerInfo, signCreAttestationArtifact } from '@backend/services/telegraph/evidenceSigner.js';

const logger = new Logger('McpTelegraphVerificationController');

type VerdictValue = 'correct' | 'incorrect' | 'partial' | 'unknown';

const VERDICTS = new Set<VerdictValue>(['correct', 'incorrect', 'partial', 'unknown']);

interface ModelOutcomeCase {
  caseId: string;
  outcomes: Record<string, string>;
}

interface ModelAggregate {
  total: number;
  correct: number;
  incorrect: number;
  partial: number;
  unknown: number;
  verifiedAccuracy: number | null;
  unknownRate: number | null;
}

function normalizeVerdict(value: unknown): VerdictValue {
  const normalized = String(value ?? '').trim().toLowerCase();
  return VERDICTS.has(normalized as VerdictValue) ? (normalized as VerdictValue) : 'unknown';
}

function rate(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null;
}

function emptyAggregate(): ModelAggregate {
  return {
    total: 0,
    correct: 0,
    incorrect: 0,
    partial: 0,
    unknown: 0,
    verifiedAccuracy: null,
    unknownRate: null,
  };
}

/** Aggregate per-model verdicts using Mission 10's unknown-excluded accuracy rule. */
export function compareModelOutcomes(input: {
  cases?: ModelOutcomeCase[];
  baselineModel?: string;
}) {
  const cases = Array.isArray(input.cases) ? input.cases : [];
  const aggregates = new Map<string, ModelAggregate>();
  const transitions = new Map<
    string,
    { incorrectToCorrect: number; correctToIncorrect: number; correctToUnknown: number }
  >();

  for (const testCase of cases) {
    const baseline = input.baselineModel
      ? normalizeVerdict(testCase.outcomes?.[input.baselineModel])
      : null;
    for (const [model, rawVerdict] of Object.entries(testCase.outcomes ?? {})) {
      const verdict = normalizeVerdict(rawVerdict);
      const aggregate = aggregates.get(model) ?? emptyAggregate();
      aggregate.total += 1;
      aggregate[verdict] += 1;
      aggregates.set(model, aggregate);

      if (input.baselineModel && model !== input.baselineModel && baseline) {
        const transition = transitions.get(model) ?? {
          incorrectToCorrect: 0,
          correctToIncorrect: 0,
          correctToUnknown: 0,
        };
        if (baseline !== 'correct' && verdict === 'correct') transition.incorrectToCorrect += 1;
        if (baseline === 'correct' && verdict === 'incorrect') transition.correctToIncorrect += 1;
        if (baseline === 'correct' && verdict === 'unknown') transition.correctToUnknown += 1;
        transitions.set(model, transition);
      }
    }
  }

  const models = Object.fromEntries(
    [...aggregates.entries()].map(([model, aggregate]) => {
      const decided = aggregate.correct + aggregate.incorrect + aggregate.partial;
      return [
        model,
        {
          ...aggregate,
          verifiedAccuracy: rate(aggregate.correct, decided),
          unknownRate: rate(aggregate.unknown, aggregate.total),
        },
      ];
    }),
  );

  return {
    caseCount: cases.length,
    baselineModel: input.baselineModel ?? null,
    models,
    directionalTransitionsVsBaseline: Object.fromEntries(transitions),
    accuracyRule:
      'correct / (correct + incorrect + partial); unknown is reported separately and never treated as correct',
  };
}

/** Compute Mission 10 cost/accuracy economics from explicit verdict counts. */
export function costPerVerifiedAnswer(input: {
  totalCostUsd?: number;
  correct?: number;
  incorrect?: number;
  partial?: number;
  unknown?: number;
}) {
  const totalCostUsd = Number(input.totalCostUsd ?? 0);
  const correct = Math.max(0, Math.floor(Number(input.correct ?? 0)));
  const incorrect = Math.max(0, Math.floor(Number(input.incorrect ?? 0)));
  const partial = Math.max(0, Math.floor(Number(input.partial ?? 0)));
  const unknown = Math.max(0, Math.floor(Number(input.unknown ?? 0)));
  const total = correct + incorrect + partial + unknown;
  const decided = correct + incorrect + partial;

  return {
    totalCostUsd,
    total,
    correct,
    incorrect,
    partial,
    unknown,
    verifiedAccuracy: rate(correct, decided),
    unknownRate: rate(unknown, total),
    costPerVerifiedCorrectUsd: correct > 0 ? totalCostUsd / correct : null,
    costPerEvaluatedAnswerUsd: decided > 0 ? totalCostUsd / decided : null,
    accuracyRule:
      'correct / (correct + incorrect + partial); unknown is reported separately and never treated as correct',
  };
}

/** Build a safe supplier-payment evidence plan without purchasing intelligence or settling. */
export function paymentScreeningPlan(input: {
  supplier?: { name?: string; type?: string; country?: string };
  payment?: { amountUsd?: number; rail?: string; payee?: string };
}) {
  const supplier = input.supplier ?? {};
  const payment = input.payment ?? {};
  const amountUsd = Number(payment.amountUsd ?? 0);
  const amountTier = amountUsd >= 10000 ? 'high' : amountUsd >= 1000 ? 'medium' : 'low';

  return {
    execution: 'plan_only',
    paymentExecuted: false,
    x402SpendUsd: 0,
    supplier,
    payment,
    amountTier,
    requiredEvidence: [
      'sanctions_screening_match',
      'corporate_registry_lookup',
      'vendor_verify',
      'adverse_media_or_counterparty_context',
    ],
    decisionPolicy: {
      clear: 'eligible_for_settlement_after_policy_and_spend_guards_pass',
      hit: 'fail_closed_before_settlement',
      unknown: 'hold_for_human_review',
    },
    humanReviewRequired: amountTier === 'high',
    nextSafeAction:
      'present this plan to an operator or explicitly approved paid execution flow; do not settle from this endpoint',
  };
}

const TOOL_MANIFESTS = {
  compare_model_outcomes: {
    name: 'compare_model_outcomes',
    description:
      'Aggregate correct, incorrect, partial, and unknown model outcomes across a fixed case set, with optional directional comparison against a baseline model.',
    input_schema: {
      type: 'object',
      required: ['cases'],
      properties: {
        baselineModel: { type: 'string' },
        cases: {
          type: 'array',
          items: {
            type: 'object',
            required: ['caseId', 'outcomes'],
            properties: {
              caseId: { type: 'string' },
              outcomes: { type: 'object', additionalProperties: { type: 'string' } },
            },
          },
        },
      },
    },
  },
  cost_per_verified_answer: {
    name: 'cost_per_verified_answer',
    description:
      'Compute verified accuracy, unknown rate, and cost per verified correct answer from disclosed cost and verdict counts.',
    input_schema: {
      type: 'object',
      required: ['totalCostUsd', 'correct', 'incorrect', 'unknown'],
      properties: {
        totalCostUsd: { type: 'number' },
        correct: { type: 'integer' },
        incorrect: { type: 'integer' },
        partial: { type: 'integer' },
        unknown: { type: 'integer' },
      },
    },
  },
  hash_evidence_bundle: {
    name: 'hash_evidence_bundle',
    description:
      'Return the deterministic SHA-256 hash of a canonicalized evidence payload for independent verification.',
    input_schema: {
      type: 'object',
      required: ['evidence'],
      properties: { evidence: {} },
    },
  },
  verify_evidence_authenticity: {
    name: 'verify_evidence_authenticity',
    description:
      'Verify Telegraph evidence-bundle seals and recorder-created CRE artifact hashes/signatures, returning an explicit trust level without echoing evidence payloads.',
    input_schema: {
      type: 'object',
      properties: {
        evidenceBundle: { type: 'object' },
        creArtifact: { type: 'object' },
        trustedSigners: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  payment_screening_plan: {
    name: 'payment_screening_plan',
    description:
      'Build a non-executing supplier-payment evidence plan. Never purchases intelligence, moves funds, or settles payment.',
    input_schema: {
      type: 'object',
      properties: {
        supplier: { type: 'object' },
        payment: { type: 'object' },
      },
    },
  },
  verify_task_result: {
    name: 'verify_task_result',
    description:
      'Verify a claimed agent task outcome against required checks, cost caps, ground truth, confidence, and evidence authenticity. Returns a fail-closed verdict (correct/incorrect/incomplete/unverifiable), a release action (accept/hold/reject), and an EIP-191 signed CRE attestation when a signer is configured.',
    input_schema: {
      type: 'object',
      required: ['task', 'candidate'],
      properties: {
        task: {
          type: 'object',
          required: ['objective'],
          properties: {
            id: { type: 'string' },
            objective: { type: 'string' },
            domain: { type: 'string' },
            maxCostUsd: { type: 'number' },
          },
        },
        candidate: {
          type: 'object',
          properties: {
            decision: { type: 'string' },
            outcome: { type: 'string' },
            confidence: { type: 'number' },
            minConfidence: { type: 'number' },
            claimedCostUsd: { type: 'number' },
          },
        },
        evidence: {
          type: 'object',
          properties: {
            checks: {
              type: 'array',
              items: {
                type: 'object',
                required: ['name'],
                properties: {
                  name: { type: 'string' },
                  status: { type: 'string', enum: ['pass', 'fail', 'missing', 'unknown'] },
                  required: { type: 'boolean' },
                  detail: { type: 'string' },
                },
              },
            },
            evidenceBundle: { type: 'object' },
            creArtifact: { type: 'object' },
            trustedSigners: { type: 'array', items: { type: 'string' } },
          },
        },
        groundTruth: {
          type: 'object',
          properties: {
            expectedDecision: { type: 'string' },
            expectedOutcome: { type: 'string' },
          },
        },
        humanApproval: {
          type: 'object',
          properties: {
            required: { type: 'boolean' },
            approved: { type: 'boolean' },
          },
        },
      },
    },
  },
  evaluate_risk_circuit_breaker: {
    name: 'evaluate_risk_circuit_breaker',
    description:
      'Evaluate a risk event against an optional verified Telegraph signal and return a deterministic circuit-breaker action (auto_hold, hold_precautionary, review_only, no_hold_cleared, monitor_only) plus an EIP-191 signed CRE attestation. Verified incidents auto-hold matching spend policies; cleared signals avoid false-alarm downtime; unverified critical alerts fail closed.',
    input_schema: {
      type: 'object',
      required: ['event'],
      properties: {
        event: {
          type: 'object',
          required: ['type', 'title', 'severity'],
          properties: {
            id: { type: 'string' },
            type: {
              type: 'string',
              enum: ['exploit', 'depeg', 'sanction', 'vulnerability', 'regulatory'],
            },
            title: { type: 'string' },
            summary: { type: 'string' },
            severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
            affectedProtocols: { type: 'array', items: { type: 'string' } },
            affectedTokens: { type: 'array', items: { type: 'string' } },
            timestamp: { type: 'string' },
          },
        },
        signal: {
          type: 'object',
          required: ['verdict'],
          properties: {
            minerId: { type: 'string' },
            intent: { type: 'string' },
            verdict: { type: 'string', enum: ['confirmed', 'clear', 'unconfirmed', 'unknown'] },
            confidence: { type: 'number' },
            minConfidence: { type: 'number' },
            costUsd: { type: 'number' },
            runId: { type: 'string' },
            evidenceHash: { type: 'string' },
          },
        },
        matchedPolicies: {
          type: 'array',
          items: {
            type: 'object',
            required: ['policyId', 'policyName'],
            properties: {
              policyId: { type: 'string' },
              policyName: { type: 'string' },
            },
          },
        },
      },
    },
  },
  build_erc8004_reputation_feedback: {
    name: 'build_erc8004_reputation_feedback',
    description:
      'Convert a Cognivern assurance/verification/circuit-breaker artifact hash into a Monad ERC-8004 ReputationRegistry giveFeedback payload with ready calldata (agentId optional). The payload is never broadcast here; anchoredOnChain stays false until submitted.',
    input_schema: {
      type: 'object',
      required: ['domain', 'outcome', 'evidenceHash'],
      properties: {
        domain: {
          type: 'string',
          enum: ['supplier-payment-assurance', 'task-verification', 'risk-circuit-breaker'],
        },
        outcome: { type: 'string' },
        evidenceHash: { type: 'string' },
        agentId: { type: 'string' },
        endpoint: { type: 'string' },
        feedbackURI: { type: 'string' },
        chainId: { type: 'number' },
        reputationRegistry: { type: 'string' },
      },
    },
  },
} as const;

type ToolName = keyof typeof TOOL_MANIFESTS;

export class McpTelegraphVerificationController {
  /** GET /api/mcp/telegraph-verification — public tool catalog. */
  async getManifest(_req: Request, res: Response): Promise<void> {
    res.json({
      success: true,
      data: {
        schema_version: 'v1',
        name: 'cognivern-telegraph-verification',
        display_name: 'Cognivern Telegraph Verification Tools',
        execution_mode:
          'deterministic local tools only; no paid Telegraph calls, x402 purchases, or settlement',
        tools: Object.values(TOOL_MANIFESTS),
        evidenceSigner: getEvidenceSignerInfo(),
      },
      timestamp: new Date().toISOString(),
    });
  }

  /** POST /api/mcp/telegraph-verification/:tool — execute a local deterministic tool. */
  async execute(req: Request, res: Response): Promise<void> {
    const callId = randomUUID();
    const timestamp = new Date().toISOString();
    const tool = req.params.tool as ToolName;

    try {
      if (!(tool in TOOL_MANIFESTS)) {
        res.status(404).json({
          success: false,
          error: { code: 'TOOL_NOT_FOUND', message: `Unknown Telegraph verification tool: ${tool}` },
          timestamp,
        });
        return;
      }

      let result: unknown;
      if (tool === 'compare_model_outcomes') {
        if (!Array.isArray(req.body?.cases)) {
          res.status(400).json({
            success: false,
            error: { code: 'BAD_REQUEST', message: 'cases must be an array' },
            timestamp,
          });
          return;
        }
        result = compareModelOutcomes(req.body);
      } else if (tool === 'cost_per_verified_answer') {
        result = costPerVerifiedAnswer(req.body ?? {});
      } else if (tool === 'hash_evidence_bundle') {
        if (!('evidence' in (req.body ?? {}))) {
          res.status(400).json({
            success: false,
            error: { code: 'BAD_REQUEST', message: 'evidence is required' },
            timestamp,
          });
          return;
        }
        result = {
          algorithm: 'sha256-canonical-json',
          hash: sha256CanonicalJson(req.body.evidence),
        };
      } else if (tool === 'verify_evidence_authenticity') {
        if (!('evidenceBundle' in (req.body ?? {})) && !('creArtifact' in (req.body ?? {}))) {
          res.status(400).json({
            success: false,
            error: {
              code: 'BAD_REQUEST',
              message: 'evidenceBundle or creArtifact is required',
            },
            timestamp,
          });
          return;
        }
        result = verifyTelegraphEvidenceAuthenticity(req.body ?? {});
      } else if (tool === 'verify_task_result') {
        if (
          typeof req.body?.task?.objective !== 'string' ||
          req.body.task.objective.trim().length === 0 ||
          typeof req.body?.candidate !== 'object' ||
          req.body.candidate === null
        ) {
          res.status(400).json({
            success: false,
            error: {
              code: 'BAD_REQUEST',
              message: 'task.objective (non-empty string) and candidate (object) are required',
            },
            timestamp,
          });
          return;
        }
        const verification = evaluateTaskResult(req.body);
        const attestation = await signCreAttestationArtifact({
          type: 'telegraph.task_verification',
          data: {
            taskId: req.body.task.id ?? null,
            domain: req.body.task.domain ?? null,
            verdict: verification.verdict,
            releaseAction: verification.releaseAction,
            evidenceHash: verification.evidenceHash,
            reasons: verification.reasons,
          },
        });
        result = { ...verification, attestation };
      } else if (tool === 'evaluate_risk_circuit_breaker') {
        const event = req.body?.event;
        if (
          typeof event?.type !== 'string' ||
          typeof event?.title !== 'string' ||
          event.title.trim().length === 0 ||
          typeof event?.severity !== 'string'
        ) {
          res.status(400).json({
            success: false,
            error: {
              code: 'BAD_REQUEST',
              message: 'event.type, event.title (non-empty), and event.severity are required',
            },
            timestamp,
          });
          return;
        }
        const decision = evaluateRiskCircuitBreaker(req.body);
        const attestation = await signCreAttestationArtifact({
          type: 'telegraph.risk_circuit_breaker',
          data: {
            eventId: decision.event.id ?? null,
            eventType: decision.event.type,
            severity: decision.event.severity,
            action: decision.action,
            shouldHoldPolicies: decision.shouldHoldPolicies,
            evidenceHash: decision.evidenceHash,
          },
        });
        result = { ...decision, attestation };
      } else if (tool === 'build_erc8004_reputation_feedback') {
        const { domain, outcome, evidenceHash } = req.body ?? {};
        const validDomain =
          domain === 'supplier-payment-assurance' ||
          domain === 'task-verification' ||
          domain === 'risk-circuit-breaker';
        const hashClean =
          typeof evidenceHash === 'string'
            ? evidenceHash.startsWith('0x')
              ? evidenceHash.slice(2)
              : evidenceHash
            : '';
        if (
          !validDomain ||
          typeof outcome !== 'string' ||
          outcome.trim().length === 0 ||
          !/^[0-9a-fA-F]{64}$/.test(hashClean)
        ) {
          res.status(400).json({
            success: false,
            error: {
              code: 'BAD_REQUEST',
              message:
                'domain (supplier-payment-assurance | task-verification | risk-circuit-breaker), outcome (non-empty string), and evidenceHash (64-hex) are required',
            },
            timestamp,
          });
          return;
        }
        result = buildErc8004FeedbackFromAssurance(req.body);
      } else {
        result = paymentScreeningPlan(req.body ?? {});
      }

      res.json({
        success: true,
        data: {
          tool,
          callId,
          executionMode: 'local_deterministic_no_payment',
          result,
          timestamp,
        },
        timestamp,
      });
    } catch (error) {
      logger.warn('Telegraph verification tool failed', {
        callId,
        tool,
        error: error instanceof Error ? error.message : String(error),
      });
      res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error',
        },
        timestamp,
      });
    }
  }
}
