/**
 * Deterministic verification helpers for Telegraph evidence authenticity.
 *
 * These checks deliberately separate three different claims that are easy to
 * conflate: whether a bundle is internally hash-consistent, whether a CRE
 * artifact hash/signature verifies, and whether the recovered signer is one
 * the caller has chosen to trust. No raw specialist payload is required or
 * returned.
 */

import { ethers } from 'ethers';
import { sha256CanonicalJson } from './stableJson.js';

const HEX64 = /^[0-9a-f]{64}$/i;
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export type TelegraphEvidenceTrustLevel =
  | 'trusted_signed_cre_artifact'
  | 'signed_cre_artifact_untrusted_signer'
  | 'unsigned_hash_linked_evidence'
  | 'caller_supplied_shape_only'
  | 'invalid'
  | 'insufficient_input';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function lowerHex(value: unknown): string | null {
  return typeof value === 'string' && HEX64.test(value) ? value.toLowerCase() : null;
}

function normalizeAddress(value: unknown): string | null {
  return typeof value === 'string' && EVM_ADDRESS.test(value) ? value.toLowerCase() : null;
}

/** Verify the self-sealing canonical SHA-256 hash of a Telegraph evidence bundle. */
export function verifyEvidenceBundleSeal(bundle: unknown) {
  if (!isRecord(bundle)) {
    return { present: false, schemaValid: false, sealValid: false, evidenceHash: null };
  }
  const evidenceHash = lowerHex(bundle.evidenceHash);
  const { evidenceHash: _embedded, ...core } = bundle;
  const sealValid = evidenceHash !== null && sha256CanonicalJson(core) === evidenceHash;
  return {
    present: true,
    schemaValid: bundle.schema === 'cognivern.telegraph.compliant-call-evidence.v1',
    sealValid,
    evidenceHash,
  };
}

/**
 * Recompute and verify the recorder-created CRE artifact evidence.
 *
 * The recorder signs `keccak256(JSON.stringify({ id, type, data, createdAt }))`
 * as an EIP-191 message. This is not the same algorithm as Telegraph's
 * canonical SHA-256 artifact-data hash; the distinction is intentional and is
 * reported as part of the trust level rather than hidden.
 */
export function verifyCreArtifactEvidence(
  artifact: unknown,
  trustedSigners: string[] = [],
) {
  if (!isRecord(artifact)) {
    return {
      present: false,
      hashValid: false,
      signaturePresent: false,
      signatureValid: false,
      signer: null,
      signerTrusted: false,
    };
  }
  const evidence = isRecord(artifact.evidence) ? artifact.evidence : {};
  const recordedHash = typeof evidence.hash === 'string' ? evidence.hash.toLowerCase() : null;
  const signedPayload = {
    id: artifact.id,
    type: artifact.type,
    data: artifact.data,
    createdAt: artifact.createdAt,
  };
  const recomputedHash = ethers.keccak256(
    ethers.toUtf8Bytes(JSON.stringify(signedPayload)),
  ).toLowerCase();
  const hashValid = recordedHash !== null && recordedHash === recomputedHash;

  const signature = typeof evidence.signature === 'string' ? evidence.signature : null;
  const declaredSigner = normalizeAddress(evidence.signer);
  let recoveredSigner: string | null = null;
  let signatureValid = false;
  if (signature) {
    try {
      recoveredSigner = ethers.verifyMessage(recomputedHash, signature).toLowerCase();
      signatureValid =
        hashValid && recoveredSigner !== null && recoveredSigner === declaredSigner;
    } catch {
      signatureValid = false;
    }
  }

  const trusted = new Set(
    trustedSigners.map(normalizeAddress).filter((v): v is string => v !== null),
  );
  const signerTrusted = recoveredSigner !== null && trusted.has(recoveredSigner);

  return {
    present: true,
    hashValid,
    recomputedHash,
    signaturePresent: signature !== null,
    signatureValid,
    signer: recoveredSigner ?? declaredSigner,
    signerTrusted,
  };
}

/** Evaluate the strongest honestly supported trust level for supplied evidence. */
export function verifyTelegraphEvidenceAuthenticity(input: {
  evidenceBundle?: unknown;
  creArtifact?: unknown;
  trustedSigners?: unknown;
}) {
  const trustedSigners = Array.isArray(input.trustedSigners)
    ? input.trustedSigners.filter((v): v is string => typeof v === 'string')
    : [];
  const bundle = verifyEvidenceBundleSeal(input.evidenceBundle);
  const artifact = verifyCreArtifactEvidence(input.creArtifact, trustedSigners);

  const suppliedObjectCount = Number(bundle.present) + Number(artifact.present);
  let trustLevel: TelegraphEvidenceTrustLevel = 'insufficient_input';
  if (suppliedObjectCount > 0) {
    const anyInvalid =
      (bundle.present && !bundle.sealValid) ||
      (artifact.present && (!artifact.hashValid || (artifact.signaturePresent && !artifact.signatureValid)));
    if (anyInvalid) {
      trustLevel = 'invalid';
    } else if (artifact.present && artifact.signatureValid && artifact.signerTrusted) {
      trustLevel = 'trusted_signed_cre_artifact';
    } else if (artifact.present && artifact.signatureValid) {
      trustLevel = 'signed_cre_artifact_untrusted_signer';
    } else if ((bundle.present && bundle.sealValid) || (artifact.present && artifact.hashValid)) {
      trustLevel = 'unsigned_hash_linked_evidence';
    } else {
      trustLevel = 'caller_supplied_shape_only';
    }
  }

  return {
    valid:
      trustLevel === 'trusted_signed_cre_artifact' ||
      trustLevel === 'signed_cre_artifact_untrusted_signer' ||
      trustLevel === 'unsigned_hash_linked_evidence',
    trustLevel,
    checks: {
      bundle,
      artifact,
    },
    limitations: [
      'a valid bundle seal proves internal hash consistency, not issuer authorization or upstream source truth',
      'a valid CRE artifact signature proves possession of the signing key for the recorded payload; signer trust is caller policy',
      'unsigned or omitted CRE artifacts remain hash-linked evidence only and are not cryptographically authenticated',
      'miner payload truth, upstream source freshness, and CRE service compromise are not disproven by these checks',
    ],
  };
}
