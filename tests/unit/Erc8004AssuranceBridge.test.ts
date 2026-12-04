import { describe, expect, it } from 'vitest';
import type { Request, Response } from 'express';
import { ethers } from 'ethers';
import {
  buildErc8004FeedbackFromAssurance,
  normalizeBytes32Hash,
  scoreForAssuranceOutcome,
} from '../../src/backend/services/telegraph/erc8004AssuranceBridge.js';
import { MonadX402Controller } from '../../src/backend/modules/api/controllers/MonadX402Controller.js';
import { McpTelegraphVerificationController } from '../../src/backend/modules/api/controllers/McpTelegraphVerificationController.js';

const HASH = 'ab'.repeat(32);

function mockResponse() {
  const state: { statusCode: number; body?: unknown } = { statusCode: 200 };
  const res = {
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      state.body = payload;
      return res;
    },
  } as unknown as Response;
  return { res, state };
}

describe('scoreForAssuranceOutcome', () => {
  it('scores pass/hold/fail tiers correctly', () => {
    for (const o of ['proceed', 'correct', 'accept', 'no_hold_cleared', 'monitor_only']) {
      expect(scoreForAssuranceOutcome(o)).toBe(100);
    }
    for (const o of ['hold', 'incomplete', 'unverifiable', 'hold_precautionary', 'review_only']) {
      expect(scoreForAssuranceOutcome(o)).toBe(50);
    }
    for (const o of ['reject', 'incorrect', 'auto_hold', 'denied', 'failed']) {
      expect(scoreForAssuranceOutcome(o)).toBe(0);
    }
    expect(scoreForAssuranceOutcome('something_else')).toBe(50);
    expect(scoreForAssuranceOutcome('  ACCEPT ')).toBe(100);
  });
});

describe('normalizeBytes32Hash', () => {
  it('normalizes valid hashes with or without 0x', () => {
    expect(normalizeBytes32Hash(HASH)).toBe(`0x${HASH}`);
    expect(normalizeBytes32Hash(`0x${HASH.toUpperCase()}`)).toBe(`0x${HASH}`);
  });

  it('throws on invalid hashes', () => {
    for (const bad of ['', 'xyz', HASH.slice(0, 63), `${HASH}ff`, '0xzz' + HASH.slice(4)]) {
      expect(() => normalizeBytes32Hash(bad)).toThrow(/64 hex/);
    }
  });
});

describe('buildErc8004FeedbackFromAssurance', () => {
  it('builds an honest payload without agentId (no fabricated calldata)', () => {
    const result = buildErc8004FeedbackFromAssurance({
      domain: 'task-verification',
      outcome: 'accept',
      evidenceHash: HASH,
    });
    expect(result).toMatchObject({
      schema: 'cognivern.erc8004.assurance-feedback.v1',
      anchoredOnChain: false,
      executionMode: 'payload_ready_requires_agent_id',
      calldata: null,
      submitEndpoint: '/api/erc8004/agents/:agentId/feedback',
    });
    expect(result.payload).toMatchObject({
      agentId: null,
      value: 100,
      valueDecimals: 0,
      tag1: 'task-verification',
      tag2: 'accept',
      feedbackHash: `0x${HASH}`,
    });
  });

  it('encodes giveFeedback calldata that decodes back exactly', () => {
    const result = buildErc8004FeedbackFromAssurance({
      domain: 'risk-circuit-breaker',
      outcome: 'auto_hold',
      evidenceHash: HASH,
      agentId: '42',
      endpoint: 'https://api.cognivern.persidian.com/api/test',
      feedbackURI: 'ipfs://evidence',
    });
    expect(result.executionMode).toBe('calldata_ready_for_reputation_registry');
    expect(result.submitEndpoint).toBe('/api/erc8004/agents/42/feedback');
    expect(result.calldata).toMatch(/^0x/);
    expect(result.payload.value).toBe(0);

    const iface = new ethers.Interface([
      'function giveFeedback(uint256 agentId, int128 value, uint8 valueDecimals, string tag1, string tag2, string endpoint, string feedbackURI, bytes32 feedbackHash)',
    ]);
    const decoded = iface.decodeFunctionData('giveFeedback', result.calldata!);
    expect(decoded.agentId).toBe(42n);
    expect(decoded.value).toBe(0n);
    expect(Number(decoded.valueDecimals)).toBe(0);
    expect(decoded.tag1).toBe('risk-circuit-breaker');
    expect(decoded.tag2).toBe('auto_hold');
    expect(decoded.endpoint).toBe('https://api.cognivern.persidian.com/api/test');
    expect(decoded.feedbackURI).toBe('ipfs://evidence');
    expect(decoded.feedbackHash).toBe(`0x${HASH}`);
  });

  it('rejects non-integer agentId without fabricating calldata', () => {
    const result = buildErc8004FeedbackFromAssurance({
      domain: 'supplier-payment-assurance',
      outcome: 'hold',
      evidenceHash: HASH,
      agentId: 'not-a-number',
    });
    expect(result.calldata).toBeNull();
    expect(result.executionMode).toBe('payload_ready_requires_agent_id');
  });
});

describe('controller wiring', () => {
  it('paidEvidence attaches erc8004Feedback to supplier-payment evidence', async () => {
    const { res, state } = mockResponse();
    await new MonadX402Controller().paidEvidence(
      {
        body: {
          supplier: { name: 'Example Supplier' },
          payment: { amountUsd: 6000 },
          humanApproval: { approved: true },
          erc8004AgentId: '7',
        },
      } as unknown as Request,
      res,
    );
    const body = state.body as {
      data: {
        evidenceHash: string;
        erc8004Feedback: {
          anchoredOnChain: boolean;
          calldata: string | null;
          payload: { agentId: string; feedbackHash: string; tag1: string };
        };
      };
    };
    expect(body.data.erc8004Feedback.anchoredOnChain).toBe(false);
    expect(body.data.erc8004Feedback.payload.agentId).toBe('7');
    expect(body.data.erc8004Feedback.payload.tag1).toBe('supplier-payment-assurance');
    expect(body.data.erc8004Feedback.payload.feedbackHash).toBe(`0x${body.data.evidenceHash}`);
    expect(body.data.erc8004Feedback.calldata).toMatch(/^0x/);
  });

  it('getConfig exposes the ERC-8004 reputation bridge metadata', () => {
    const { res, state } = mockResponse();
    new MonadX402Controller().getConfig({} as Request, res);
    const body = state.body as {
      data: { erc8004ReputationBridge: { supported: boolean; chainId: number } };
    };
    expect(body.data.erc8004ReputationBridge.supported).toBe(true);
    expect(typeof body.data.erc8004ReputationBridge.chainId).toBe('number');
  });

  it('build_erc8004_reputation_feedback tool validates and builds', async () => {
    const controller = new McpTelegraphVerificationController();

    const res = mockResponse();
    await controller.execute(
      {
        params: { tool: 'build_erc8004_reputation_feedback' },
        body: {
          domain: 'task-verification',
          outcome: 'accept',
          evidenceHash: HASH,
          agentId: '3',
        },
      } as unknown as Request,
      res.res,
    );
    const result = (res.state.body as { data: { result: { anchoredOnChain: boolean; calldata: string } } })
      .data.result;
    expect(result.anchoredOnChain).toBe(false);
    expect(result.calldata).toMatch(/^0x/);

    for (const bad of [
      { outcome: 'x', evidenceHash: HASH },
      { domain: 'task-verification', outcome: '', evidenceHash: HASH },
      { domain: 'bogus', outcome: 'x', evidenceHash: HASH },
      { domain: 'task-verification', outcome: 'x', evidenceHash: 'zz' },
      { domain: 'task-verification', outcome: 'x' },
    ]) {
      const badRes = mockResponse();
      await controller.execute(
        { params: { tool: 'build_erc8004_reputation_feedback' }, body: bad } as unknown as Request,
        badRes.res,
      );
      expect(badRes.state.statusCode).toBe(400);
    }
  });
});
