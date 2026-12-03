import { describe, expect, it } from 'vitest';
import { ethers } from 'ethers';
import {
  verifyCreArtifactEvidence,
  verifyEvidenceBundleSeal,
  verifyTelegraphEvidenceAuthenticity,
} from '../../src/backend/services/telegraph/evidenceAuthenticity.js';
import { sha256CanonicalJson } from '../../src/backend/services/telegraph/stableJson.js';

function bundle() {
  const core = {
    schema: 'cognivern.telegraph.compliant-call-evidence.v1',
    generatedAt: '2026-12-03T00:00:00.000Z',
    attemptId: 'attempt-1',
    workspaceId: 'ws',
    agentId: 'agent',
    request: { bodyHash: 'a'.repeat(64) },
  };
  return { ...core, evidenceHash: sha256CanonicalJson(core) };
}

async function signedArtifact() {
  const wallet = ethers.Wallet.createRandom();
  const artifact = {
    id: 'artifact-1',
    type: 'telegraph.signal',
    data: { workspaceId: 'ws', miner: { id: '6161' }, signal: { confidenceMet: true } },
    createdAt: '2026-12-03T00:00:00.000Z',
  };
  const hash = ethers.keccak256(
    ethers.toUtf8Bytes(
      JSON.stringify({
        id: artifact.id,
        type: artifact.type,
        data: artifact.data,
        createdAt: artifact.createdAt,
      }),
    ),
  );
  const signature = await wallet.signMessage(hash);
  return {
    wallet,
    artifact: {
      ...artifact,
      evidence: { hash, signature, signer: wallet.address },
    },
  };
}

describe('verifyEvidenceBundleSeal', () => {
  it('recomputes a valid canonical bundle seal', () => {
    const result = verifyEvidenceBundleSeal(bundle());
    expect(result).toMatchObject({ present: true, schemaValid: true, sealValid: true });
  });

  it('detects tampering', () => {
    const tampered = { ...bundle(), attemptId: 'attempt-2' };
    expect(verifyEvidenceBundleSeal(tampered).sealValid).toBe(false);
  });
});

describe('verifyCreArtifactEvidence', () => {
  it('recomputes hash and verifies a recorder-style EIP-191 artifact signature', async () => {
    const { artifact, wallet } = await signedArtifact();
    const result = verifyCreArtifactEvidence(artifact, [wallet.address]);
    expect(result).toMatchObject({
      hashValid: true,
      signaturePresent: true,
      signatureValid: true,
      signer: wallet.address.toLowerCase(),
      signerTrusted: true,
    });
  });

  it('rejects a signature when the artifact payload changes', async () => {
    const { artifact, wallet } = await signedArtifact();
    const tampered = {
      ...artifact,
      data: { ...(artifact.data as Record<string, unknown>), mandateId: 'changed' },
    };
    const result = verifyCreArtifactEvidence(tampered, [wallet.address]);
    expect(result.hashValid).toBe(false);
    expect(result.signatureValid).toBe(false);
  });

  it('does not treat an otherwise valid signer as trusted without a trust pin', async () => {
    const { artifact } = await signedArtifact();
    const result = verifyTelegraphEvidenceAuthenticity({ creArtifact: artifact });
    expect(result.valid).toBe(true);
    expect(result.trustLevel).toBe('signed_cre_artifact_untrusted_signer');
    expect(result.checks.artifact.signerTrusted).toBe(false);
  });
});

describe('verifyTelegraphEvidenceAuthenticity', () => {
  it('reports trusted signed evidence as the strongest level', async () => {
    const { artifact, wallet } = await signedArtifact();
    const result = verifyTelegraphEvidenceAuthenticity({
      evidenceBundle: bundle(),
      creArtifact: artifact,
      trustedSigners: [wallet.address],
    });
    expect(result.valid).toBe(true);
    expect(result.trustLevel).toBe('trusted_signed_cre_artifact');
  });


  it('treats an unsigned but internally valid CRE artifact as hash-linked evidence', async () => {
    const { artifact } = await signedArtifact();
    const unsigned = {
      ...artifact,
      evidence: { hash: (artifact.evidence as { hash: string }).hash },
    };
    const result = verifyTelegraphEvidenceAuthenticity({ creArtifact: unsigned });
    expect(result.valid).toBe(true);
    expect(result.trustLevel).toBe('unsigned_hash_linked_evidence');
  });

  it('keeps valid unsigned bundles at hash-linked rather than cryptographic trust', () => {
    const result = verifyTelegraphEvidenceAuthenticity({ evidenceBundle: bundle() });
    expect(result.valid).toBe(true);
    expect(result.trustLevel).toBe('unsigned_hash_linked_evidence');
  });

  it('fails closed when any supplied object is inconsistent', async () => {
    const { artifact, wallet } = await signedArtifact();
    const result = verifyTelegraphEvidenceAuthenticity({
      evidenceBundle: { ...bundle(), workspaceId: 'tampered' },
      creArtifact: artifact,
      trustedSigners: [wallet.address],
    });
    expect(result.valid).toBe(false);
    expect(result.trustLevel).toBe('invalid');
  });

  it('requires at least one evidence object', () => {
    expect(verifyTelegraphEvidenceAuthenticity({}).trustLevel).toBe('insufficient_input');
  });
});
