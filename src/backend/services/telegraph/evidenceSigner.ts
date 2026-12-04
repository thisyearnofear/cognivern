/**
 * EIP-191 CRE attestation signer.
 *
 * Signs `keccak256(JSON.stringify({ id, type, data, createdAt }))` exactly as
 * `verifyCreArtifactEvidence()` and `CreRunRecorder` verify it — same payload
 * key order, same message digest. The signer key comes from
 * `EVIDENCE_SIGNING_KEY` (preferred) or `FILECOIN_PRIVATE_KEY` (shared ops
 * key). Only the public address is ever exposed; the private key never
 * leaves this module.
 */

import { randomUUID } from 'node:crypto';
import { ethers } from 'ethers';

export type EvidenceSignerInfo =
  | { configured: true; algorithm: 'eip191-keccak256'; address: string }
  | { configured: false; algorithm: null; address: null };

export interface CreAttestation {
  id: string;
  type: string;
  data: Record<string, unknown>;
  createdAt: string;
  evidence: { hash: string; signature?: string; signer?: string };
}

export interface SignedAttestation {
  signed: true;
  trustLevel: 'signed_cre_artifact_untrusted_signer';
  algorithm: 'eip191-keccak256';
  signer: string;
  signature: string;
  hash: string;
  creArtifact: CreAttestation;
}

export interface UnsignedAttestation {
  signed: false;
  trustLevel: 'unsigned_hash_linked_evidence';
  algorithm: 'keccak256-hash-only';
  signer: null;
  signature: null;
  hash: string;
  creArtifact: CreAttestation;
}

function resolveKey(env: NodeJS.ProcessEnv): string | null {
  const pk = env.EVIDENCE_SIGNING_KEY ?? env.FILECOIN_PRIVATE_KEY;
  return typeof pk === 'string' && pk.trim().length > 0 ? pk.trim() : null;
}

function tryWallet(pk: string | null): ethers.Wallet | null {
  if (!pk) return null;
  try {
    return new ethers.Wallet(pk);
  } catch {
    return null;
  }
}

/** Public signer metadata only — never the private key. */
export function getEvidenceSignerInfo(
  env: NodeJS.ProcessEnv = process.env,
): EvidenceSignerInfo {
  const wallet = tryWallet(resolveKey(env));
  if (!wallet) return { configured: false, algorithm: null, address: null };
  return { configured: true, algorithm: 'eip191-keccak256', address: wallet.address };
}

/**
 * Sign (or hash-link, when no key is configured) a CRE attestation artifact.
 * `trustLevel` is honest at emission time: a valid signature still reads
 * `signed_cre_artifact_untrusted_signer` until a caller pins the signer in
 * `trustedSigners` and upgrades it to `trusted_signed_cre_artifact`.
 */
export async function signCreAttestationArtifact(params: {
  type: string;
  data: Record<string, unknown>;
  id?: string;
  createdAt?: string;
  privateKey?: string;
  env?: NodeJS.ProcessEnv;
}): Promise<SignedAttestation | UnsignedAttestation> {
  const id = params.id ?? randomUUID();
  const createdAt = params.createdAt ?? new Date().toISOString();
  const env = params.env ?? process.env;
  const hash = ethers.keccak256(
    ethers.toUtf8Bytes(
      JSON.stringify({ id, type: params.type, data: params.data, createdAt }),
    ),
  );

  const pk = params.privateKey ?? resolveKey(env);
  const wallet = tryWallet(pk);

  if (wallet) {
    const signature = await wallet.signMessage(hash);
    return {
      signed: true,
      trustLevel: 'signed_cre_artifact_untrusted_signer',
      algorithm: 'eip191-keccak256',
      signer: wallet.address,
      signature,
      hash,
      creArtifact: {
        id,
        type: params.type,
        data: params.data,
        createdAt,
        evidence: { hash, signature, signer: wallet.address },
      },
    };
  }

  return {
    signed: false,
    trustLevel: 'unsigned_hash_linked_evidence',
    algorithm: 'keccak256-hash-only',
    signer: null,
    signature: null,
    hash,
    creArtifact: {
      id,
      type: params.type,
      data: params.data,
      createdAt,
      evidence: { hash },
    },
  };
}
