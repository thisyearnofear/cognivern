'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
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

const RUNNER_PATH = [
  { step: '01', label: 'Evidence', detail: 'bounded specialist checks' },
  { step: '02', label: 'Gate', detail: 'finance release policy' },
  { step: '03', label: 'Review', detail: 'person required when uncertain' },
  { step: '04', label: 'Artifact', detail: 'hash-linked decision record' },
] as const;

const CASES = [
  {
    id: 'unregistered-supplier',
    label: 'Unregistered supplier',
    summary:
      'Synthetic supplier · $48,000 test case · Northwind Meridian Components Ltd · test expects hold',
  },
  {
    id: 'listed-entity',
    label: 'Listed entity',
    summary: 'MAHAN AIR · test expects reject',
  },
  {
    id: 'individual-name-match',
    label: 'Individual name match',
    summary: 'Viktor Anatolyevich Bout · test expects hold',
  },
  {
    id: 'registered-clear',
    label: 'Registered clear supplier',
    summary: 'Siemens Aktiengesellschaft · test expects proceed',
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
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!artifact) return;
    resultRef.current?.focus({ preventScroll: true });
    resultRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [artifact]);
  function clearResult() {
    setArtifact(null);
    setCopied(null);
    setError(null);
  }
  const fullyPriced =
    artifact?.costAccounting.modelCostCoverage === 'all_observed_model_calls_priced';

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
      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-[0.24em] text-primary">
            Run the working agent · controlled test
          </p>
          <h2
            id="judge-runner-title"
            className="mt-2 text-3xl font-bold tracking-tight"
            style={heading}
          >
            Should this supplier payment proceed?
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Run one fixed synthetic case. Cognivern buys only the evidence the mandate allows,
            applies the release policy, and compares the result with the model alone.
          </p>
          <div className="mt-5 rounded-2xl border border-amber-500/30 bg-amber-500/[0.055] p-4 text-sm leading-relaxed text-amber-800 dark:text-amber-200">
            <div className="flex items-center gap-2 font-medium">
              <LockKeyhole className="h-4 w-4" aria-hidden />
              Controlled judging access
            </div>
            <p className="mt-2">
              Enter the private judge code. It unlocks only this fixed runner in this browser
              session.
            </p>
          </div>

          <div className="mt-5 rounded-2xl border border-border bg-background/60 p-4">
            <div className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
              Decision path
            </div>
            <ol className="mt-3 grid grid-cols-2 gap-2">
              {RUNNER_PATH.map((item) => (
                <li key={item.step} className="rounded-xl border border-border bg-card px-3 py-2.5">
                  <span className="font-mono text-[11px] text-primary" style={mono}>
                    {item.step}
                  </span>
                  <div className="mt-0.5 text-sm font-semibold text-foreground">{item.label}</div>
                  <div className="mt-0.5 text-xs leading-snug text-muted-foreground">
                    {item.detail}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="min-w-0 self-start rounded-3xl border border-border bg-card p-5 shadow-sm">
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
                disabled={running}
                onChange={(event) => {
                  clearResult();
                  setCaseId(event.target.value as CaseId);
                }}
                className={inputClass}
              >
                {CASES.map((item) => (
                  <option key={item.id} value={item.id}>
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
                disabled={running}
                onChange={(event) => {
                  clearResult();
                  setModelLabel(event.target.value);
                }}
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
              Up to two $0.02 testnet evidence checks, plus model usage. No supplier payment.
            </span>
          </div>
          <div aria-live="polite" className="mt-3 min-h-5 text-sm">
            {running && (
              <p className="text-muted-foreground">
                Evidence purchase and model comparison in progress. This can take up to a minute;
                the result below will be the actual response, not a replayed script.
              </p>
            )}
            {error && (
              <div>
                <p className="text-red-700 dark:text-red-300">{error}</p>
                <a
                  href="#evidence"
                  className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  View saved examples (not a live result)
                  <ArrowUpRight className="h-3 w-3" aria-hidden />
                </a>
              </div>
            )}
          </div>

          {artifact && (
            <div
              ref={resultRef}
              tabIndex={-1}
              role="region"
              aria-label="Supplier assurance result"
              className="mt-5 scroll-mt-6 space-y-5 border-t border-border pt-5 outline-none [overflow-wrap:anywhere]"
            >
              <div className="text-sm text-muted-foreground">
                {artifact.case.supplier.name} ·{' '}
                {new Intl.NumberFormat('en-US', {
                  style: 'currency',
                  currency: 'USD',
                  maximumFractionDigits: 2,
                }).format(artifact.case.supplier.paymentUsd)}{' '}
                via {artifact.case.supplier.paymentRail}
              </div>

              <div className="flex flex-wrap items-center gap-4">
                {artifact.comparison.governed.finalDecision === 'proceed' ? (
                  <span className="inline-flex items-center rounded-md border-2 border-emerald-600/70 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-700 shadow-sm dark:text-emerald-300">
                    {artifact.execution.supplierPaymentExecuted === false
                      ? 'Eligible, not executed'
                      : 'Eligible'}
                  </span>
                ) : (
                  <DecisionStamp
                    decision={
                      artifact.comparison.governed.finalDecision === 'reject' ? 'denied' : 'held'
                    }
                  />
                )}
                <div>
                  <div className="text-sm font-semibold text-foreground">
                    Governed decision: {artifact.comparison.governed.finalDecision}
                  </div>
                  <div className="font-mono text-xs text-muted-foreground" style={mono}>
                    decided by {artifact.comparison.governed.decidedBy}
                  </div>
                </div>
                {artifact.humanOversight.reviewRequired && (
                  <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-200">
                    Human review required
                  </span>
                )}
                {artifact.execution.supplierPaymentExecuted === false && (
                  <span className="rounded-full border border-border bg-background/70 px-2.5 py-1 text-xs font-medium text-muted-foreground">
                    No supplier payment executed
                  </span>
                )}
                {artifact.comparison.incorrectBaselineCorrected === true && (
                  <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    Model decision corrected
                  </span>
                )}
              </div>

              {artifact.gate?.reasons.includes(
                'incomplete_evidence_check:registry_lookup_not_found',
              ) &&
                artifact.comparison.governed.finalDecision === 'hold' && (
                  <p className="text-sm text-muted-foreground">
                    Supplier identity could not be confirmed. Ask procurement to verify the legal
                    name and registration before release.
                  </p>
                )}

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
                          Screening: {step.verdict ?? 'not reported'} · Step:{' '}
                          {step.status ?? 'not reported'}
                        </span>
                      </div>
                      <div className="mt-3 grid gap-2 text-xs text-muted-foreground sm:grid-cols-4">
                        <span>cost {money(step.costUsd)}</span>
                        <span>latency {ms(step.latencyMs)}</span>
                        <span>
                          Follow-up {step.parentPurchased ? 'purchased' : 'not purchased'}
                        </span>
                        <span>
                          {step.status === 'held' || step.reviewRequired
                            ? 'Step flagged for review'
                            : 'No review flag reported for this step'}
                        </span>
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
                        className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground [overflow-wrap:anywhere]"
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
                {!artifact.evidence.step2Expected && artifact.evidence.steps.length === 1 && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    The workflow stopped after the first check. No second check was requested.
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
                        className="rounded-full border border-amber-500/30 px-2 py-0.5 font-mono text-[11px] text-amber-800 [overflow-wrap:anywhere] dark:text-amber-200"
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
                <Metric
                  label="Model meter"
                  value={fullyPriced ? money(artifact.costAccounting.modelCostUsd) : 'Incomplete'}
                />
                <Metric
                  label={fullyPriced ? 'Measured total' : 'Known subtotal'}
                  value={money(artifact.costAccounting.totalMeasuredUsd)}
                />
                <Metric label="Run duration" value={ms(artifact.durationMs)} />
                {!fullyPriced && (
                  <p className="text-xs text-muted-foreground sm:col-span-4">
                    Some model costs are unknown. The subtotal includes only recorded charges.
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-border bg-background/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-foreground">Portable artifact</div>
                    <div
                      className="mt-1 break-all font-mono text-xs text-muted-foreground"
                      style={mono}
                      title={artifact.evidenceHash}
                    >
                      sha256 {artifact.evidenceHash}
                    </div>
                    {artifact.attestation && (
                      <div className="mt-1 text-xs text-muted-foreground">
                        {!artifact.attestation.signed
                          ? 'Unsigned record. The hash alone does not identify the signer.'
                          : artifact.attestation.trustLevel ===
                              'signed_cre_artifact_untrusted_signer'
                            ? 'Signed record. Signer trust has not been established.'
                            : `Attestation: ${artifact.attestation.trustLevel}`}
                        {artifact.attestation.signed && artifact.attestation.signer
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
                      <li key={boundary} className="[overflow-wrap:anywhere]">
                        {boundary}
                      </li>
                    ))}
                    {artifact.attestation && (
                      <li>Attestation trust level: {artifact.attestation.trustLevel}</li>
                    )}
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
