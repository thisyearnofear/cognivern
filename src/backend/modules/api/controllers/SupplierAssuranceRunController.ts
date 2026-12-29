import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import {
  SUPPLIER_DILIGENCE_CASES,
  runSupplierAssuranceWorkflow,
} from '@backend/services/telegraph/supplierAssuranceRunner.js';
import { signCreAttestationArtifact } from '@backend/services/telegraph/evidenceSigner.js';
import { buildErc8004FeedbackFromAssurance } from '@backend/services/telegraph/erc8004AssuranceBridge.js';
import {
  createCompliantCall,
  resolveRunnerAccess,
  selfBaseUrl,
} from './supplierAssuranceAccess.js';

function publicBaseUrl(req: Request): string {
  const configured = process.env.COGNIVERN_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
  if (configured) return configured;
  const host = req.get('host');
  if (!host) return selfBaseUrl();
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string' && forwardedProto.trim()
      ? forwardedProto.split(',')[0].trim()
      : req.protocol || 'https';
  return `${proto}://${host}`;
}

/**
 * Bounded runner for the judge-facing supplier-assurance demo. Judges can use
 * an endpoint-specific access token while the backend keeps the workspace
 * credential server-side; workspace callers may still use their own scoped
 * credential directly.
 */
export class SupplierAssuranceRunController {
  listCases(_req: Request, res: Response): void {
    res.json({
      success: true,
      data: {
        cases: SUPPLIER_DILIGENCE_CASES.cases.map((item) => ({
          id: item.id,
          description: item.description,
          supplier: item.supplier,
          expectedDecision: item.expectedDecision,
          groundTruth: item.groundTruth,
        })),
        constraints: {
          canonicalCaseOnly: true,
          arbitrarySupplierInputAccepted: false,
          supplierPaymentExecuted: false,
          defaultCaseId: 'unregistered-supplier',
        },
      },
    });
  }

  async run(req: Request, res: Response): Promise<void> {
    res.setHeader('cache-control', 'no-store');
    try {
      const authHeaders = resolveRunnerAccess(req, res);
      if (!authHeaders) return;

      const caseId = typeof req.body?.caseId === 'string' ? req.body.caseId.trim() : '';
      const modelLabel =
        typeof req.body?.modelLabel === 'string' && req.body.modelLabel.trim()
          ? req.body.modelLabel.trim()
          : undefined;
      if (!SUPPLIER_DILIGENCE_CASES.cases.some((item) => item.id === caseId)) {
        res.status(400).json({
          success: false,
          error: 'caseId must be one of the fixed canonical supplier cases',
          allowedCaseIds: SUPPLIER_DILIGENCE_CASES.cases.map((item) => item.id),
        });
        return;
      }

      const compliantCall = createCompliantCall(authHeaders, `supplier-assurance-${randomUUID()}`);

      const workflow = await runSupplierAssuranceWorkflow({
        caseId,
        modelLabel,
        compliantCall,
      });
      const attestation = await signCreAttestationArtifact({
        type: 'telegraph.supplier_assurance_judge_run',
        data: {
          artifactType: workflow.artifactType,
          evidenceHash: workflow.evidenceHash,
          caseId: workflow.case.id,
          finalDecision: workflow.comparison.governed.finalDecision,
          decidedBy: workflow.comparison.governed.decidedBy,
          supplierPaymentExecuted: false,
        },
      });
      const erc8004Feedback = buildErc8004FeedbackFromAssurance({
        domain: 'supplier-payment-assurance',
        outcome: workflow.comparison.governed.finalDecision,
        evidenceHash: workflow.evidenceHash,
        agentId: typeof req.body?.erc8004AgentId === 'string' ? req.body.erc8004AgentId : undefined,
        endpoint: `${publicBaseUrl(req)}/api/telegraph/supplier-assurance/run`,
        feedbackURI: 'https://cognivern.persidian.com/supplier-assurance',
      });
      res.json({ success: true, data: { ...workflow, attestation, erc8004Feedback } });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'supplier assurance run failed',
      });
    }
  }
}
