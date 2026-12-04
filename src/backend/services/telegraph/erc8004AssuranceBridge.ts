/**
 * Monad ERC-8004 assurance → reputation feedback bridge.
 *
 * Converts any Cognivern assurance / verification / circuit-breaker artifact
 * into a deterministic `ReputationRegistry.giveFeedback(...)` payload with
 * ready-to-broadcast calldata. `anchoredOnChain` stays false: nothing here
 * broadcasts; the calldata only becomes on-chain fact once submitted through
 * `Erc8004Service.giveFeedback` and a tx hash returns.
 */

import { ethers } from 'ethers';
import { erc8004Config } from '@backend/shared/config/index.js';

const GIVE_FEEDBACK_ABI = [
  'function giveFeedback(uint256 agentId, int128 value, uint8 valueDecimals, string tag1, string tag2, string endpoint, string feedbackURI, bytes32 feedbackHash)',
];

export type AssuranceDomain =
  | 'supplier-payment-assurance'
  | 'task-verification'
  | 'risk-circuit-breaker';

export interface Erc8004FeedbackBridgeInput {
  domain: AssuranceDomain;
  outcome: string;
  evidenceHash: string;
  agentId?: string;
  endpoint?: string;
  feedbackURI?: string;
  chainId?: number;
  reputationRegistry?: string;
}

const SCORE_TABLE: Record<string, number> = {
  proceed: 100,
  correct: 100,
  accept: 100,
  no_hold_cleared: 100,
  monitor_only: 100,
  hold: 50,
  incomplete: 50,
  unverifiable: 50,
  hold_precautionary: 50,
  review_only: 50,
  reject: 0,
  incorrect: 0,
  auto_hold: 0,
  denied: 0,
  failed: 0,
};

/** Reputation score for an assurance outcome; unknown outcomes score neutral. */
export function scoreForAssuranceOutcome(outcome: string): number {
  return SCORE_TABLE[outcome.trim().toLowerCase()] ?? 50;
}

/** Normalize a 64-hex SHA-256 into a lowercase 0x-prefixed bytes32. */
export function normalizeBytes32Hash(hash: string): string {
  const clean = hash.startsWith('0x') ? hash.slice(2) : hash;
  if (!/^[0-9a-fA-F]{64}$/.test(clean)) {
    throw new Error('evidenceHash must be 64 hex characters (optionally 0x-prefixed)');
  }
  return `0x${clean.toLowerCase()}`;
}

/**
 * Build the ERC-8004 feedback payload (and calldata when a real agentId is
 * supplied). Never fabricates an agentId: without one the payload is honest
 * `payload_ready_requires_agent_id` with `calldata: null`.
 */
export function buildErc8004FeedbackFromAssurance(input: Erc8004FeedbackBridgeInput) {
  const chainId = input.chainId ?? erc8004Config.chainId;
  const reputationRegistry = input.reputationRegistry ?? erc8004Config.reputationRegistry;

  const value = scoreForAssuranceOutcome(input.outcome);
  const tag1 = input.domain;
  const tag2 = input.outcome.trim().toLowerCase();
  const feedbackHash = normalizeBytes32Hash(input.evidenceHash);
  const endpoint = input.endpoint ?? '';
  const feedbackURI = input.feedbackURI ?? '';

  const agentId = typeof input.agentId === 'string' && /^\d+$/.test(input.agentId)
    ? input.agentId
    : undefined;

  let calldata: string | null = null;
  if (agentId !== undefined) {
    const iface = new ethers.Interface(GIVE_FEEDBACK_ABI);
    calldata = iface.encodeFunctionData('giveFeedback', [
      agentId,
      value,
      0,
      tag1,
      tag2,
      endpoint,
      feedbackURI,
      feedbackHash,
    ]);
  }

  return {
    schema: 'cognivern.erc8004.assurance-feedback.v1' as const,
    anchoredOnChain: false as const,
    executionMode: calldata
      ? ('calldata_ready_for_reputation_registry' as const)
      : ('payload_ready_requires_agent_id' as const),
    chainId,
    reputationRegistry,
    submitEndpoint: agentId
      ? `/api/erc8004/agents/${agentId}/feedback`
      : '/api/erc8004/agents/:agentId/feedback',
    payload: {
      agentId: agentId ?? null,
      value,
      valueDecimals: 0,
      tag1,
      tag2,
      endpoint,
      feedbackURI,
      feedbackHash,
    },
    calldata,
    limitations: [
      'this payload is not yet broadcast on-chain; anchoredOnChain remains false until submitted to the Monad ERC-8004 ReputationRegistry',
      'feedbackHash commits the canonical SHA-256 of the Cognivern assurance artifact on-chain so any counterparty can verify tamper resistance',
    ],
  };
}
