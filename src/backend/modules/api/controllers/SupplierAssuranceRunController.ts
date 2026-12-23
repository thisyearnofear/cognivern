import type { Request, Response } from 'express';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import {
  SUPPLIER_DILIGENCE_CASES,
  runSupplierAssuranceWorkflow,
  type JsonObject,
} from '@backend/services/telegraph/supplierAssuranceRunner.js';
import { signCreAttestationArtifact } from '@backend/services/telegraph/evidenceSigner.js';
import { buildErc8004FeedbackFromAssurance } from '@backend/services/telegraph/erc8004AssuranceBridge.js';
import { SUPPLIER_ASSURANCE_JUDGE_TOKEN_HEADER } from '@backend/middleware/supplierAssuranceJudgeToken.js';

function selfBaseUrl(): string {
  const configured = process.env.COGNIVERN_SELF_BASE_URL?.replace(/\/$/, '');
  if (configured) return configured;
  return `http://127.0.0.1:${process.env.PORT ?? 3001}`;
}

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

function forwardedAuthHeaders(req: Request): Record<string, string> {
  const apiKey = req.headers['x-api-key'];
  if (typeof apiKey === 'string' && apiKey.trim()) {
    return { 'x-api-key': apiKey.trim() };
  }
  const authorization = req.headers.authorization;
  if (typeof authorization === 'string' && authorization.trim()) {
    return { authorization };
  }
  return {};
}

function suppliedJudgeToken(req: Request): string | null {
  const token = req.headers[SUPPLIER_ASSURANCE_JUDGE_TOKEN_HEADER];
  return typeof token === 'string' && token.trim() ? token.trim() : null;
}

function secretMatches(supplied: string, expected: string): boolean {
  const suppliedBuffer = Buffer.from(supplied);
  const expectedBuffer = Buffer.from(expected);
  return (
    suppliedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(suppliedBuffer, expectedBuffer)
  );
}

async function readJsonResponse(response: globalThis.Response): Promise<unknown> {
  const text = await response.text();
  try {
    return text === '' ? {} : JSON.parse(text);
  } catch {
    return { rawText: text.slice(0, 500) };
  }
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
      const judgeToken = suppliedJudgeToken(req);
      const configuredJudgeToken = process.env.SUPPLIER_ASSURANCE_JUDGE_TOKEN?.trim();
      const usesJudgeToken = Boolean(
        judgeToken && configuredJudgeToken && secretMatches(judgeToken, configuredJudgeToken),
      );
      if (judgeToken && !usesJudgeToken) {
        res
          .status(401)
          .json({ success: false, error: 'Invalid supplier-assurance judge access token' });
        return;
      }

      let authHeaders: Record<string, string>;
      if (usesJudgeToken) {
        const serviceApiKey =
          process.env.SUPPLIER_ASSURANCE_SERVICE_API_KEY?.trim() ||
          process.env.COGNIVERN_SERVICE_API_KEY?.trim();
        if (!serviceApiKey) {
          res.status(503).json({
            success: false,
            error: 'Supplier-assurance judge access is not fully configured on this deployment',
          });
          return;
        }
        authHeaders = { 'x-api-key': serviceApiKey };
      } else {
        if (!req.workspaceId) {
          res.status(401).json({ success: false, error: 'Workspace authentication required' });
          return;
        }
        // Enforce the spend scope locally as well as in keyScopes: this endpoint
        // is a convenience orchestrator over compliant-call, so a read-only key
        // must not gain purchase authority merely because the runner is new.
        if (req.apiKeyRecord && !req.apiKeyRecord.scopes.includes('spend:execute')) {
          res.status(403).json({
            success: false,
            error: 'Insufficient scope: this key requires "spend:execute"',
            required: 'spend:execute',
          });
          return;
        }
        authHeaders = forwardedAuthHeaders(req);
        if (Object.keys(authHeaders).length === 0) {
          res.status(401).json({ success: false, error: 'Workspace credential required' });
          return;
        }
      }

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

      const baseUrl = selfBaseUrl();
      const runNonce = randomUUID();
      const compliantCall = async (body: JsonObject, step: number): Promise<unknown> => {
        const response = await fetch(`${baseUrl}/api/telegraph/compliant-call`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'idempotency-key': `supplier-assurance-${runNonce}-step-${step}`,
            ...authHeaders,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(45_000),
        });
        const parsed = await readJsonResponse(response);
        if (!response.ok) {
          const upstreamError =
            typeof parsed === 'object' && parsed !== null && 'error' in parsed
              ? String((parsed as { error?: unknown }).error).slice(0, 300)
              : `HTTP ${response.status}`;
          throw new Error(`evidence purchase ${step} failed: ${upstreamError}`);
        }
        return parsed;
      };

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
