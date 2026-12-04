import { describe, expect, it } from 'vitest';
import { ethers } from 'ethers';
import { evaluateTaskResult } from '../../src/backend/services/telegraph/taskResultEvaluator.js';
import {
  getEvidenceSignerInfo,
  signCreAttestationArtifact,
} from '../../src/backend/services/telegraph/evidenceSigner.js';
import { verifyTelegraphEvidenceAuthenticity } from '../../src/backend/services/telegraph/evidenceAuthenticity.js';

const baseTask = { id: 't1', objective: 'Screen and release a supplier payout' };
const passChecks = [
  { name: 'sanctions_screening', status: 'pass' as const, required: true },
  { name: 'registry_lookup', status: 'pass' as const, required: true },
];

describe('evaluateTaskResult', () => {
  it('accepts a fully passing task as correct', () => {
    const result = evaluateTaskResult({
      task: baseTask,
      candidate: { decision: 'approve' },
      evidence: { checks: passChecks },
    });
    expect(result).toMatchObject({
      verdict: 'correct',
      releaseAction: 'accept',
      reasons: ['all_required_checks_passed'],
    });
    expect(result.completeness).toMatchObject({
      totalChecks: 2,
      requiredTotal: 2,
      requiredPassed: 2,
      ratio: 1,
    });
    expect(result.evidenceHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('rejects when a required check fails', () => {
    const result = evaluateTaskResult({
      task: baseTask,
      candidate: { decision: 'approve' },
      evidence: {
        checks: [{ name: 'sanctions_screening', status: 'fail', required: true }],
      },
    });
    expect(result.verdict).toBe('incorrect');
    expect(result.releaseAction).toBe('reject');
    expect(result.reasons).toContain('required_check_failed:sanctions_screening');
  });

  it('rejects when claimed cost exceeds the task cap', () => {
    const result = evaluateTaskResult({
      task: { ...baseTask, maxCostUsd: 5 },
      candidate: { decision: 'approve', claimedCostUsd: 7.5 },
      evidence: { checks: passChecks },
    });
    expect(result.verdict).toBe('incorrect');
    expect(result.reasons).toContain('cost_cap_exceeded');
  });

  it('rejects on ground-truth decision mismatch', () => {
    const result = evaluateTaskResult({
      task: baseTask,
      candidate: { decision: 'Approve' },
      evidence: { checks: passChecks },
      groundTruth: { expectedDecision: 'deny' },
    });
    expect(result.verdict).toBe('incorrect');
    expect(result.reasons).toContain('ground_truth_decision_mismatch');
  });

  it('rejects on ground-truth outcome mismatch', () => {
    const result = evaluateTaskResult({
      task: baseTask,
      candidate: { outcome: 'released' },
      evidence: { checks: passChecks },
      groundTruth: { expectedOutcome: 'refunded' },
    });
    expect(result.reasons).toContain('ground_truth_outcome_mismatch');
  });

  it('rejects when supplied evidence authenticity is invalid', () => {
    const result = evaluateTaskResult({
      task: baseTask,
      candidate: {},
      evidence: {
        checks: passChecks,
        creArtifact: {
          id: 'a1',
          type: 'x',
          data: {},
          createdAt: '2026-01-01T00:00:00.000Z',
          evidence: { hash: 'deadbeef'.repeat(8) },
        },
      },
    });
    expect(result.verdict).toBe('incorrect');
    expect(result.reasons).toContain('evidence_authenticity_invalid');
  });

  it('holds as incomplete when a required check is missing', () => {
    const result = evaluateTaskResult({
      task: baseTask,
      candidate: { decision: 'approve' },
      evidence: {
        checks: [
          { name: 'sanctions_screening', status: 'pass', required: true },
          { name: 'operator_signoff', status: 'missing', required: true },
        ],
      },
    });
    expect(result).toMatchObject({ verdict: 'incomplete', releaseAction: 'hold' });
    expect(result.reasons).toContain('required_check_incomplete:operator_signoff');
  });

  it('holds as incomplete when required human approval is absent', () => {
    const result = evaluateTaskResult({
      task: baseTask,
      candidate: { decision: 'approve' },
      evidence: { checks: passChecks },
      humanApproval: { required: true, approved: false },
    });
    expect(result.verdict).toBe('incomplete');
    expect(result.reasons).toContain('human_approval_absent');
  });

  it('holds as incomplete when confidence is below the minimum', () => {
    const result = evaluateTaskResult({
      task: baseTask,
      candidate: { decision: 'approve', confidence: 0.4, minConfidence: 0.8 },
      evidence: { checks: passChecks },
    });
    expect(result.verdict).toBe('incomplete');
    expect(result.reasons).toContain('confidence_below_threshold');
  });

  it('reports unverifiable when no checks, evidence, or ground truth exist', () => {
    const result = evaluateTaskResult({ task: baseTask, candidate: {} });
    expect(result).toMatchObject({
      verdict: 'unverifiable',
      releaseAction: 'hold',
      reasons: ['no_verifiable_evidence'],
    });
  });

  it('does not count optional checks against completeness', () => {
    const result = evaluateTaskResult({
      task: baseTask,
      candidate: {},
      evidence: {
        checks: [
          { name: 'required_pass', status: 'pass', required: true },
          { name: 'optional_fail', status: 'fail', required: false },
        ],
      },
    });
    expect(result.verdict).toBe('correct');
    expect(result.completeness.requiredTotal).toBe(1);
  });
});

describe('signCreAttestationArtifact', () => {
  it('round-trips through verifyTelegraphEvidenceAuthenticity', async () => {
    const wallet = ethers.Wallet.createRandom();
    const attestation = await signCreAttestationArtifact({
      type: 'telegraph.task_verification',
      data: { verdict: 'correct' },
      privateKey: wallet.privateKey,
      env: {},
    });
    expect(attestation.signed).toBe(true);
    expect(attestation.trustLevel).toBe('signed_cre_artifact_untrusted_signer');
    expect(attestation.signer).toBe(wallet.address);

    const untrusted = verifyTelegraphEvidenceAuthenticity({
      creArtifact: attestation.creArtifact,
    });
    expect(untrusted.trustLevel).toBe('signed_cre_artifact_untrusted_signer');

    const trusted = verifyTelegraphEvidenceAuthenticity({
      creArtifact: attestation.creArtifact,
      trustedSigners: [wallet.address],
    });
    expect(trusted.trustLevel).toBe('trusted_signed_cre_artifact');
  });

  it('falls back to hash-linked evidence without a key', async () => {
    const attestation = await signCreAttestationArtifact({
      type: 'telegraph.task_verification',
      data: { verdict: 'correct' },
      env: {},
    });
    expect(attestation).toMatchObject({
      signed: false,
      trustLevel: 'unsigned_hash_linked_evidence',
      algorithm: 'keccak256-hash-only',
      signer: null,
      signature: null,
    });
    const verified = verifyTelegraphEvidenceAuthenticity({
      creArtifact: attestation.creArtifact,
    });
    expect(verified.trustLevel).toBe('unsigned_hash_linked_evidence');
  });

  it('reports signer info without exposing private material', () => {
    const wallet = ethers.Wallet.createRandom();
    const info = getEvidenceSignerInfo({ EVIDENCE_SIGNING_KEY: wallet.privateKey });
    expect(info).toEqual({
      configured: true,
      algorithm: 'eip191-keccak256',
      address: wallet.address,
    });
    expect(getEvidenceSignerInfo({})).toEqual({
      configured: false,
      algorithm: null,
      address: null,
    });
    expect(JSON.stringify(info)).not.toContain(wallet.privateKey.replace(/^0x/, ''));
  });
});
