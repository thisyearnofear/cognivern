'use client';

import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ClipboardCopy,
  Download,
  FileJson,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
} from 'lucide-react';
import { DecisionStamp } from '@/components/primitives/decision-stamp';

const mono = { fontFamily: 'var(--font-jetbrains-mono), monospace' };
const heading = { fontFamily: 'var(--font-space-grotesk), sans-serif' };

const CASES = [
  {
    id: 'unregistered-supplier',
    label: 'Unregistered supplier',
    summary: 'Northwind Meridian Components Ltd · expected hold',
    recommended: true,
  },
  {
    id: 'listed-entity',
    label: 'Listed entity',
    summary: 'MAHAN AIR · expected reject',
    recommended: false,
  },
  {
    id: 'individual-name-match',
    label: 'Individual name match',
    summary: 'Viktor Anatolyevich Bout · expected hold',
    recommended: false,
  },
  {
    id: 'registered-clear',
    label: 'Registered clear supplier',
    summary: 'Siemens Aktiengesellschaft · expected proceed',
    recommended: false,
  },
] as const;

type CaseId = (typeof CASES)[number]['id'];
type Decision = 'proceed' | 'hold' | 'reject';

interface RunnerStep {
  step: number;
  screenMinerId?: string;
  verdict?: string;
  status?: string;
  blocked?: boolean;
  reviewRequired?: boolean;
  screeningRunId?: string | null;
  gateRunId?: string | null;
  parentRunId?: string | null;
  evidenceHash?: string;
  parentResponseHash?: string;
  costUsd?: number | null;
  latencyMs?: number;
  parentPurchased: boolean;
  parentRiskSignals?: string[];
  error?: string;
}

interface RunnerArtifact {
  artifactType: string;
  generatedAt: string;
  durationMs: number;
  evidenceHash: string;
  case: {
    id: CaseId;
    description?: string;
    supplier: {
      name: string;
      type: 'entity' | 'individual';
      country: string;
      paymentUsd: number;
      paymentRail: string;
    };
    expectedDecision: Decision;
    groundTruth: { source: string; assertion: string; checkedAt: string };
  };
  execution: {
    specialistSpendCapUsd: number;
    maxPerCompliantCallUsd: number;
    canonicalCaseOnly: boolean;
    supplierPaymentExecuted: boolean;
  };
  evidence: {
    steps: RunnerStep[];
    step2Expected: boolean;
    specialistSpendUsd: number;
    escalations: string[];
  };
  gate: null | {
    decision: Decision;
    decidedBy: string;
    reasons: string[];
  };
  comparison: {
    model: null | {
      label: string;
      provider: string | null;
      model: string | null;
      pricingConfigured: boolean;
    };
    modelAlone: {
      decision: Decision | 'unparseable';
      correct: boolean | null;
      rationale: string | null;
      costUsd: number | null;
      latencyMs?: number;
      responseHash?: string;
      error?: string;
      skipped?: string;
    };
    governed: {
      modelDecision: Decision | 'unparseable' | null;
      finalDecision: Decision;
      decidedBy: string;
      correct: boolean;
      rationale: string | null;
      costUsd: number | null;
      latencyMs?: number;
      responseHash?: string;
      error?: string;
    };
    decisionChanged: boolean;
    incorrectBaselineCorrected: boolean | null;
  };
  costAccounting: {
    specialistSpendUsd: number;
    modelCostUsd: number;
    totalMeasuredUsd: number;
    modelCostCoverage: string;
  };
  humanOversight: {
    reviewRequired: boolean;
    escalationRunIds: string[];
    interpretation: string;
  };
  boundaries: string[];
  attestation?: {
    signed: boolean;
    trustLevel: string;
    signer: string | null;
    hash: string;
  };
}

function money(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'unpriced';
  if (value === 0) return '$0';
  if (value < 0.01) return `$${value.toFixed(6)}`;
  return `$${value.toFixed(4)}`;
}

function ms(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${(value / 1000).toFixed(1)}s`;
}

function shortHash(value: string | null | undefined): string {
  if (!value) return '—';
  return `${value.slice(0, 10)}…${value.slice(-8)}`;
}

function stampDecision(decision: Decision): 'approved' | 'held' | 'denied' {
  if (decision === 'proceed') return 'approved';
  if (decision === 'reject') return 'denied';
  return 'held';
}

function decisionLabel(decision: Decision | 'unparseable' | null): string {
  if (!decision) return 'not consulted';
  return decision;
}

function FieldLabel({ htmlFor, children }: { htmlFor: string; children: string }) {
  return (
    <label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">
      {children}
    </label>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-background/70 px-3 py-2.5">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 font-mono text-sm font-semibold text-foreground" style={mono}>
        {value}
      </div>
    </div>
  );
}

/**
 * Controlled judge runner. The endpoint-specific access code is supplied
 * privately through the championship prototype-credentials field, never
 * embedded in the public page; the browser posts it only to the same-origin
 * Next API proxy, which forwards it to the backend for this bounded workflow.
 */
export function SupplierAssuranceRunner() {
  const [judgeToken, setJudgeToken] = useState('');
  const [caseId, setCaseId] = useState<CaseId>('unregistered-supplier');
  const [modelLabel, setModelLabel] = useState('groq');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [artifact, setArtifact] = useState<RunnerArtifact | null>(null);
  const [copied, setCopied] = useState<'hash' | 'json' | null>(null);

  const selectedCase = useMemo(
    () => CASES.find((item) => item.id === caseId) ?? CASES[0],
    [caseId],
  );
  const canRun = judgeToken.trim().length >= 12 && !running;

  const runWorkflow = async () => {
    if (!canRun) return;
    setRunning(true);
    setError(null);
    setArtifact(null);
    setCopied(null);
    try {
      const response = await fetch('/api/telegraph/supplier-assurance/run', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-supplier-assurance-judge-token': judgeToken.trim(),
        },
        body: JSON.stringify({ caseId, modelLabel }),
      });
      const payload = (await response.json()) as
        | { success: true; data: RunnerArtifact }
        | { success: false; error?: string };
      if (!response.ok || payload.success !== true) {
        throw new Error(
          payload.success === false && payload.error
            ? payload.error
            : `runner request failed with HTTP ${response.status}`,
        );
      }
      setArtifact(payload.data);
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : String(runError));
    } finally {
      setRunning(false);
    }
  };

  const copy = async (kind: 'hash' | 'json') => {
    if (!artifact) return;
    try {
      await navigator.clipboard.writeText(
        kind === 'hash' ? artifact.evidenceHash : JSON.stringify(artifact, null, 2),
      );
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(null);
    }
  };

  const downloadArtifact = () => {
    if (!artifact) return;
    const blob = new Blob([JSON.stringify(artifact, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `cognivern-supplier-assurance-${artifact.case.id}-${artifact.generatedAt.replace(/[:.]/g, '-')}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const inputClass =
    'mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <section
      id="judge-runner"
      aria-labelledby="judge-runner-title"
      className="scroll-mt-8 border-y border-border py-10"
    >
      <div className="grid gap-6 lg:grid-cols-[0.82fr_1.18fr]">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.24em] text-primary">
            Judge-triggerable workflow · controlled access
          </p>
          <h2
            id="judge-runner-title"
            className="mt-2 text-3xl font-bold tracking-tight"
            style={heading}
          >
            Run fresh evidence against one canonical supplier case.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            This is the live workflow behind the championship demo: the agent buys bounded testnet
            specialist evidence only after compliant screening, applies deterministic policy before
            model output, and emits a hash-linked artifact. It never executes the supplier payment.
          </p>
          <div className="mt-5 rounded-2xl border border-amber-500/30 bg-amber-500/[0.055] p-4 text-sm leading-relaxed text-amber-800 dark:text-amber-200">
            <div className="flex items-center gap-2 font-medium">
              <LockKeyhole className="h-4 w-4" aria-hidden />
              Controlled judging access
            </div>
            <p className="mt-2">
              Use the judge access code supplied in the submission’s private prototype-credentials
              field. It is intentionally not embedded in this public page and is held only in this
              browser session. The code is not a wallet or workspace API key: it unlocks only this
              fixed canonical runner, while workspace and provider credentials stay server-side.
            </p>
          </div>
        </div>

        <div className="rounded-3xl border border-border bg-card p-5 shadow-sm">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="runner-api-key">Judge access code</FieldLabel>
              <div className="relative">
                <KeyRound
                  className="pointer-events-none absolute left-3 top-1/2 mt-1 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <input
                  id="runner-api-key"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={judgeToken}
                  onChange={(event) => setJudgeToken(event.target.value)}
                  placeholder="caj_… supplied privately to judges"
                  className={`${inputClass} pl-9 font-mono`}
                />
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="runner-case">Canonical case</FieldLabel>
              <select
                id="runner-case"
                value={caseId}
                onChange={(event) => setCaseId(event.target.value as CaseId)}
                className={inputClass}
              >
                {CASES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.recommended ? 'Recommended — ' : ''}
                    {item.label}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-muted-foreground">{selectedCase.summary}</p>
            </div>
            <div>
              <FieldLabel htmlFor="runner-model">Comparison model</FieldLabel>
              <select
                id="runner-model"
                value={modelLabel}
                onChange={(event) => setModelLabel(event.target.value)}
                className={inputClass}
              >
                <option value="groq">Groq open model</option>
                <option value="qwen">Qwen open model</option>
              </select>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Server-side provider keys stay inside the backend.
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!canRun}
              onClick={() => void runWorkflow()}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-transform enabled:hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden />
              {running ? 'Running bounded workflow…' : 'Run supplier assurance'}
            </button>
            <span className="text-xs text-muted-foreground">
              Cap: at most two $0.02 testnet evidence purchases; no supplier payment execution.
            </span>
          </div>
          <div aria-live="polite" className="mt-3 min-h-5 text-sm">
            {running && (
              <p className="text-muted-foreground">
                Evidence purchase and model comparison in progress. This can take up to a minute;
                the result below will be the actual response, not a replayed script.
              </p>
            )}
            {error && <p className="text-red-700 dark:text-red-300">{error}</p>}
          </div>

          {artifact && (
            <div className="mt-5 space-y-5 border-t border-border pt-5">
              <div className="flex flex-wrap items-center gap-4">
                <DecisionStamp
                  decision={stampDecision(artifact.comparison.governed.finalDecision)}
                />
                <div>
                  <div className="text-sm font-semibold text-foreground">
                    Governed decision: {artifact.comparison.governed.finalDecision}
                  </div>
                  <div className="font-mono text-xs text-muted-foreground" style={mono}>
                    decided by {artifact.comparison.governed.decidedBy}
                  </div>
                </div>
                {artifact.comparison.incorrectBaselineCorrected === true && (
                  <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    unsafe baseline corrected
                  </span>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-border bg-background/70 p-4">
                  <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Model alone
                  </div>
                  <div className="mt-2 font-mono text-lg font-semibold" style={mono}>
                    {decisionLabel(artifact.comparison.modelAlone.decision)}
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {artifact.comparison.modelAlone.rationale ??
                      artifact.comparison.modelAlone.error ??
                      artifact.comparison.modelAlone.skipped ??
                      'No rationale returned.'}
                  </p>
                </div>
                <div className="rounded-2xl border border-primary/30 bg-primary/[0.055] p-4">
                  <div className="text-xs font-medium uppercase tracking-wide text-primary">
                    Cognivern governed
                  </div>
                  <div className="mt-2 font-mono text-lg font-semibold" style={mono}>
                    {artifact.comparison.governed.finalDecision}
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {artifact.comparison.governed.rationale ??
                      artifact.humanOversight.interpretation}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-foreground">Evidence acquisition</h3>
                <ol className="mt-3 space-y-3">
                  {artifact.evidence.steps.map((step) => (
                    <li
                      key={step.step}
                      className="rounded-2xl border border-border bg-background/70 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-medium text-foreground">
                          Step {step.step}:{' '}
                          {step.step === 1
                            ? 'screen A → corporate registry'
                            : 'screen B → vendor verification'}
                        </div>
                        <span
                          className="rounded-full border border-border px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                          style={mono}
                        >
                          {step.verdict ?? 'no verdict'} · {step.status ?? 'no status'}
                        </span>
                      </div>
                      <div className="mt-3 grid gap-2 text-xs text-muted-foreground sm:grid-cols-4">
                        <span>cost {money(step.costUsd)}</span>
                        <span>latency {ms(step.latencyMs)}</span>
                        <span>parent {step.parentPurchased ? 'purchased' : 'not purchased'}</span>
                        <span>review {step.reviewRequired ? 'required' : 'not required'}</span>
                      </div>
                      {step.parentRiskSignals && step.parentRiskSignals.length > 0 && (
                        <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/[0.055] px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                          {step.parentRiskSignals.slice(0, 4).join(' · ')}
                          {step.parentRiskSignals.length > 4
                            ? ` · +${step.parentRiskSignals.length - 4} more`
                            : ''}
                        </div>
                      )}
                      {step.error && (
                        <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/[0.055] px-3 py-2 text-xs text-red-700 dark:text-red-300">
                          {step.error}
                        </div>
                      )}
                      <div
                        className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground"
                        style={mono}
                      >
                        <span title={step.evidenceHash}>
                          evidence {shortHash(step.evidenceHash)}
                        </span>
                        <span title={step.parentResponseHash ?? undefined}>
                          payload {shortHash(step.parentResponseHash)}
                        </span>
                        <span title={step.screeningRunId ?? undefined}>
                          screen {step.screeningRunId ?? '—'}
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
                {!artifact.evidence.step2Expected && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    The second evidence purchase was not made because the first gate already
                    produced a hold/reject outcome. That avoided cost is part of the evidence
                    policy.
                  </p>
                )}
              </div>

              {artifact.gate && (
                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.055] p-4">
                  <div className="text-sm font-semibold text-amber-800 dark:text-amber-200">
                    Deterministic gate: {artifact.gate.decision} / {artifact.gate.decidedBy}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {artifact.gate.reasons.map((reason) => (
                      <span
                        key={reason}
                        className="rounded-full border border-amber-500/30 px-2 py-0.5 font-mono text-[11px] text-amber-800 dark:text-amber-200"
                        style={mono}
                      >
                        {reason}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-4">
                <Metric
                  label="Evidence spend"
                  value={money(artifact.costAccounting.specialistSpendUsd)}
                />
                <Metric label="Model meter" value={money(artifact.costAccounting.modelCostUsd)} />
                <Metric
                  label="Measured total"
                  value={money(artifact.costAccounting.totalMeasuredUsd)}
                />
                <Metric label="Run duration" value={ms(artifact.durationMs)} />
              </div>

              <div className="rounded-2xl border border-border bg-background/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-foreground">Portable artifact</div>
                    <div
                      className="mt-1 font-mono text-xs text-muted-foreground"
                      style={mono}
                      title={artifact.evidenceHash}
                    >
                      sha256 {artifact.evidenceHash}
                    </div>
                    {artifact.attestation && (
                      <div className="mt-1 text-xs text-muted-foreground">
                        {artifact.attestation.trustLevel}
                        {artifact.attestation.signer
                          ? ` · signer ${shortHash(artifact.attestation.signer)}`
                          : ''}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void copy('hash')}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted/60"
                    >
                      {copied === 'hash' ? (
                        <Check className="h-3.5 w-3.5" aria-hidden />
                      ) : (
                        <ClipboardCopy className="h-3.5 w-3.5" aria-hidden />
                      )}
                      {copied === 'hash' ? 'Copied' : 'Copy hash'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void copy('json')}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted/60"
                    >
                      {copied === 'json' ? (
                        <Check className="h-3.5 w-3.5" aria-hidden />
                      ) : (
                        <FileJson className="h-3.5 w-3.5" aria-hidden />
                      )}
                      {copied === 'json' ? 'Copied' : 'Copy JSON'}
                    </button>
                    <button
                      type="button"
                      onClick={downloadArtifact}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted/60"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden />
                      Download
                    </button>
                  </div>
                </div>
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs font-medium text-primary">
                    Inspect truth boundaries
                  </summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-muted-foreground">
                    {artifact.boundaries.map((boundary) => (
                      <li key={boundary}>{boundary}</li>
                    ))}
                  </ul>
                </details>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-5 text-xs text-muted-foreground">
        Want the underlying static artifacts first?{' '}
        <a
          href="#evidence"
          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
        >
          Inspect the frozen evidence exhibits
          <ArrowUpRight className="h-3 w-3" aria-hidden />
        </a>
      </div>
    </section>
  );
}
