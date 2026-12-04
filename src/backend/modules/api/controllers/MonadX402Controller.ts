/**
 * Monad x402 paid evidence endpoint.
 *
 * The payment middleware verifies and settles the exact x402 payment before the
 * buffered evidence response is released. Configuration is explicit: without a
 * pay-to address the endpoint fails closed instead of pretending integration is
 * active.
 */

import type { NextFunction, Request, Response } from 'express';
import { paymentMiddleware, x402ResourceServer } from '@x402/express';
import { HTTPFacilitatorClient } from '@x402/core/server';
import { ExactEvmScheme } from '@x402/evm/exact/server';
import { sha256CanonicalJson } from '@backend/services/telegraph/stableJson.js';
import { evaluateSupplierPaymentAssurance } from '@backend/services/telegraph/supplierPaymentAssurance.js';
import { evaluateTaskResult } from '@backend/services/telegraph/taskResultEvaluator.js';
import { getEvidenceSignerInfo, signCreAttestationArtifact } from '@backend/services/telegraph/evidenceSigner.js';
import { buildErc8004FeedbackFromAssurance } from '@backend/services/telegraph/erc8004AssuranceBridge.js';
import { erc8004Config } from '@backend/shared/config/index.js';

export const MONAD_X402_DEFAULTS = {
  network: 'eip155:10143',
  facilitator: 'https://x402-facilitator.molandak.org',
  usdc: '0x534b2f3A21130d7a60830c2Df862319e593943A3',
  priceUsdAtomic: '1000', // 0.001 USDC, 6 decimals
  route: '/mcp/telegraph-verification/monad-x402/evidence',
} as const;

export function monadX402Config(env: NodeJS.ProcessEnv = process.env) {
  return {
    enabled: Boolean(env.MONAD_X402_PAY_TO),
    network: env.MONAD_X402_NETWORK ?? MONAD_X402_DEFAULTS.network,
    facilitator: env.MONAD_X402_FACILITATOR ?? MONAD_X402_DEFAULTS.facilitator,
    asset: env.MONAD_X402_USDC ?? MONAD_X402_DEFAULTS.usdc,
    amount: env.MONAD_X402_AMOUNT_ATOMIC ?? MONAD_X402_DEFAULTS.priceUsdAtomic,
    payTo: env.MONAD_X402_PAY_TO,
    environment: (env.MONAD_X402_NETWORK ?? MONAD_X402_DEFAULTS.network) === 'eip155:10143' ? 'testnet' : 'custom',
  };
}

export class MonadX402Controller {
  getConfig(_req: Request, res: Response): void {
    const config = monadX402Config();
    res.status(config.enabled ? 200 : 503).json({
      success: config.enabled,
      data: {
        integration: 'monad-x402',
        executionMode: config.enabled ? 'x402_exact_evm_payment_required' : 'not_configured',
        network: config.network,
        environment: config.environment,
        asset: config.asset,
        amountAtomic: config.amount,
        facilitator: config.facilitator,
        route: MONAD_X402_DEFAULTS.route,
        accessPaymentSettlement: 'x402_exact_evm_required_before_response',
        supplierPaymentExecuted: false,
        supportedModes: ['supplier_payment_assurance', 'task_verification'],
        evidenceSigner: getEvidenceSignerInfo(),
        erc8004ReputationBridge: {
          supported: true,
          chainId: erc8004Config.chainId,
          reputationRegistry: erc8004Config.reputationRegistry,
        },
      },
      ...(config.enabled ? {} : { error: 'MONAD_X402_PAY_TO is not configured' }),
    });
  }

  paymentMiddleware() {
    const config = monadX402Config();
    if (!config.payTo) {
      return (_req: Request, res: Response, _next: NextFunction) => {
        res.status(503).json({ success: false, error: 'MONAD_X402_PAY_TO is not configured' });
      };
    }

    const resourceServer = new x402ResourceServer(
      new HTTPFacilitatorClient({ url: config.facilitator }),
    ).register(config.network as `${string}:${string}`, new ExactEvmScheme());

    return paymentMiddleware(
      {
        [`POST ${MONAD_X402_DEFAULTS.route}`]: {
          accepts: {
            scheme: 'exact',
            network: config.network as `${string}:${string}`,
            payTo: config.payTo,
            price: {
              asset: config.asset,
              amount: config.amount,
              extra: { name: 'USDC', version: '2' },
            },
            maxTimeoutSeconds: 120,
          },
          description: 'Cognivern deterministic supplier-payment assurance evidence',
          mimeType: 'application/json',
          serviceName: 'Cognivern Telegraph Verification',
          tags: ['telegraph', 'verification', 'supplier-payment-assurance', 'monad'],
        },
      },
      resourceServer,
      undefined,
      undefined,
      true,
    );
  }

  async paidEvidence(req: Request, res: Response): Promise<void> {
    try {
      await this.buildPaidEvidence(req, res);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  private async buildPaidEvidence(req: Request, res: Response): Promise<void> {
    const startedAt = new Date().toISOString();
    const config = monadX402Config();

    if (req.body?.mode === 'task_verification') {
      if (
        typeof req.body?.task?.objective !== 'string' ||
        req.body.task.objective.trim().length === 0 ||
        typeof req.body?.candidate !== 'object' ||
        req.body.candidate === null
      ) {
        res.status(400).json({
          success: false,
          error: 'task.objective (non-empty string) and candidate (object) are required',
        });
        return;
      }
      const verification = evaluateTaskResult(req.body);
      const evidence = {
        artifactType: 'monad_x402_task_verification',
        generatedAt: startedAt,
        executionMode: 'deterministic_verification_after_x402_verification',
        network: config.network,
        environment: config.environment,
        asset: config.asset,
        facilitator: config.facilitator,
        accessPayment: {
          amountAtomic: config.amount,
          estimatedUsd: Number(config.amount) / 1_000_000,
          asset: config.asset,
          network: config.network,
          settledBeforeEvidenceRelease: true,
        },
        verification,
      };
      const evidenceHash = sha256CanonicalJson(evidence);
      const attestation = await signCreAttestationArtifact({
        type: 'telegraph.task_verification',
        data: {
          artifactType: evidence.artifactType,
          evidenceHash,
          verdict: verification.verdict,
          releaseAction: verification.releaseAction,
          network: config.network,
        },
      });
      const erc8004Feedback = buildErc8004FeedbackFromAssurance({
        domain: 'task-verification',
        outcome: verification.releaseAction,
        evidenceHash,
        agentId:
          typeof req.body?.erc8004AgentId === 'string' ? req.body.erc8004AgentId : undefined,
        endpoint: `https://api.cognivern.persidian.com/api${MONAD_X402_DEFAULTS.route}`,
        feedbackURI:
          typeof req.body?.feedbackURI === 'string'
            ? req.body.feedbackURI
            : 'https://cognivern.persidian.com/supplier-assurance',
      });
      res.json({ success: true, data: { ...evidence, evidenceHash, attestation, erc8004Feedback } });
      return;
    }

    const assessment = evaluateSupplierPaymentAssurance({
      supplier: typeof req.body?.supplier === 'object' ? req.body.supplier : {},
      payment: typeof req.body?.payment === 'object' ? req.body.payment : {},
      evidence: typeof req.body?.evidence === 'object' ? req.body.evidence : {},
      humanApproval: typeof req.body?.humanApproval === 'object' ? req.body.humanApproval : undefined,
    });
    const evidence = {
      artifactType: 'monad_x402_supplier_payment_assurance',
      generatedAt: startedAt,
      executionMode: 'deterministic_assurance_after_x402_verification',
      network: config.network,
      environment: config.environment,
      asset: config.asset,
      facilitator: config.facilitator,
      accessPayment: {
        amountAtomic: config.amount,
        estimatedUsd: Number(config.amount) / 1_000_000,
        asset: config.asset,
        network: config.network,
        settledBeforeEvidenceRelease: true,
      },
      assessment,
    };
    const evidenceHash = sha256CanonicalJson(evidence);
    const attestation = await signCreAttestationArtifact({
      type: 'telegraph.supplier_payment_assurance',
      data: {
        artifactType: evidence.artifactType,
        evidenceHash,
        decision: assessment.decision.decision,
        releaseEligibility: assessment.paymentExecution.releaseEligibility,
        network: config.network,
      },
    });
    const erc8004Feedback = buildErc8004FeedbackFromAssurance({
      domain: 'supplier-payment-assurance',
      outcome: assessment.decision.decision,
      evidenceHash,
      agentId:
        typeof req.body?.erc8004AgentId === 'string' ? req.body.erc8004AgentId : undefined,
      endpoint: `https://api.cognivern.persidian.com/api${MONAD_X402_DEFAULTS.route}`,
      feedbackURI:
        typeof req.body?.feedbackURI === 'string'
          ? req.body.feedbackURI
          : 'https://cognivern.persidian.com/supplier-assurance',
    });
    res.json({
      success: true,
      data: {
        ...evidence,
        evidenceHash,
        attestation,
        erc8004Feedback,
      },
    });
  }
}
