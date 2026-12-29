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
import { EvidenceFlow } from '@/components/primitives/evidence-flow';
import { SegmentedControl } from '@/components/primitives/segmented-control';
import {
  AgentRunTimeline,
  DecisionMeter,
  DecisionDelta,
  JsonTreeViewer,
  StatusChip,
  ToolCallCard,
  type DecisionRunStep,
  type DecisionStepStatus,
} from '@/components/primitives/decision-ops';
import { cn } from '@/lib/utils';

const mono = { fontFamily: 'var(--font-jetbrains-mono), monospace' };
const heading = { fontFamily: 'var(--font-space-grotesk), sans-serif' };

const CASES = [
  {
    id: 'unregistered-supplier',
    label: 'Unregistered supplier',
    supplierName: 'Northwind Meridian Components Ltd',
    country: 'HK',
    paymentUsd: 48000,
    paymentRail: 'SWIFT wire',
    expectedDecision: 'hold',
    fixture: 'Synthetic supplier · $48,000 test case',
  },
  {
    id: 'listed-entity',
    label: 'Listed entity',
    supplierName: 'MAHAN AIR',
    country: 'IR',
    paymentUsd: 48000,
    paymentRail: 'SWIFT wire',
    expectedDecision: 'reject',
    fixture: 'Sanctioned entity · $48,000 test case',
  },
  {
    id: 'individual-name-match',
    label: 'Individual name match',
    supplierName: 'Viktor Anatolyevich Bout',
    country: 'AE',
    paymentUsd: 48000,
    paymentRail: 'SWIFT wire',
    expectedDecision: 'hold',
    fixture: 'Ambiguous identity · $48,000 test case',
  },
  {
    id: 'registered-clear',
    label: 'Registered clear supplier',
    supplierName: 'Siemens Aktiengesellschaft',
    country: 'DE',
    paymentUsd: 48000,
    paymentRail: 'SWIFT wire',
    expectedDecision: 'proceed',
    fixture: 'Registered supplier · $48,000 test case',
  },
] as const;

type CaseId = (typeof CASES)[number]['id'];
type Decision = 'proceed' | 'hold' | 'reject';
type ModelLabel = 'groq' | 'qwen';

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

const ASSURANCE_TERMINAL_LABELS = {
  approved: { decision: 'Proceed', action: 'Eligible', receipt: 'Artifact' },
  held: { decision: 'Held', action: 'Review' },
  denied: { decision: 'Rejected', detail: 'not released' },
} as const;

function money(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'unpriced';
  if (value === 0) return '$0';
  if (value < 0.01) return `$${value.toFixed(6)}`;
  return `$${value.toFixed(4)}`;
}

function wholeMoney(value: number): string {
  return `$${value.toLocaleString('en-US')}`;
}

function centsMoney(value: number): string {
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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

function decisionStatus(decision: Decision): DecisionStepStatus {
  if (decision === 'proceed') return 'done';
  if (decision === 'hold') return 'held';
  return 'rejected';
}

function gateOutcome(decision: Decision): 'approved' | 'held' | 'denied' {
  if (decision === 'proceed') return 'approved';
  if (decision === 'hold') return 'held';
  return 'denied';
}

function stampDecision(decision: Decision): 'approved' | 'held' | 'denied' {
  if (decision === 'proceed') return 'approved';
  if (decision === 'hold') return 'held';
  return 'denied';
}

function runnerStepStatus(step: RunnerStep): DecisionStepStatus {
  if (step.error) return 'failed';
  if (step.status === 'held' || step.reviewRequired) return 'held';
  if (step.blocked) return 'rejected';
  return 'done';
}

function humanizeReason(reason: string): string {
  const leaf = reason.includes(':') ? reason.slice(reason.lastIndexOf(':') + 1) : reason;
  return leaf.replace(/_/g, ' ');
}

function primaryReason(artifact: RunnerArtifact): string {
  const reason = artifact.gate?.reasons[0];
  if (reason) return humanizeReason(reason);
  if (artifact.humanOversight.reviewRequired) return 'human review required';
  return 'evidence and policy aligned';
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
  const [modelLabel, setModelLabel] = useState<ModelLabel>('groq');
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

  const evidenceCalls = artifact?.evidence.steps.map((step) => {
    const status = runnerStepStatus(step);
    const name = step.step === 1 ? 'corporate_registry.lookup' : 'vendor_verification.lookup';
    const outputParts = [
      `screening ${step.verdict ?? 'not reported'}`,
      `step ${step.status ?? 'not reported'}`,
      step.parentPurchased ? 'follow-up evidence purchased' : 'follow-up evidence not purchased',
    ];
    if (step.parentRiskSignals && step.parentRiskSignals.length > 0) {
      outputParts.push(step.parentRiskSignals.slice(0, 2).join(' · '));
    }
    return (
      <ToolCallCard
        key={step.step}
        name={name}
        status={status}
        summary={step.step === 1 ? 'Resolve the legal entity before release.' : 'Verify the vendor record after a clear first screen.'}
        input={{
          supplier: artifact.case.supplier.name,
          country: artifact.case.supplier.country,
          rail: artifact.case.supplier.paymentRail,
          amount: centsMoney(artifact.case.supplier.paymentUsd),
        }}
        output={outputParts.join(' · ')}
        cost={money(step.costUsd)}
        latency={ms(step.latencyMs)}
        reviewFlag={step.status === 'held' || step.reviewRequired === true}
        error={step.error}
        technical={[
          { label: 'evidence', value: step.evidenceHash ?? '—' },
          { label: 'payload', value: step.parentResponseHash ?? '—' },
          { label: 'screen run', value: step.screeningRunId ?? '—' },
          { label: 'parent run', value: step.parentRunId ?? '—' },
        ]}
      />
    );
  }) ?? [];

  const runSteps: DecisionRunStep[] = artifact
    ? [
        {
          id: 'evidence',
          title: 'Evidence',
          status: artifact.evidence.steps.some((step) => runnerStepStatus(step) === 'failed')
            ? 'failed'
            : artifact.evidence.steps.some((step) => runnerStepStatus(step) === 'held')
              ? 'held'
              : 'done',
          detail: `${artifact.evidence.steps.length} specialist check${artifact.evidence.steps.length === 1 ? '' : 's'} inside the mandate`,
          meta: `${money(artifact.costAccounting.specialistSpendUsd)} · ${ms(artifact.durationMs)}`,
          content: (
            <div className="space-y-2">
              {evidenceCalls}
              {!artifact.evidence.step2Expected && artifact.evidence.steps.length === 1 && (
                <p className="text-xs text-muted-foreground">
                  The workflow stopped after the first check. No second check was requested.
                </p>
              )}
            </div>
          ),
        },
        {
          id: 'gate',
          title: 'Policy gate',
          status: decisionStatus(artifact.comparison.governed.finalDecision),
          detail: `decided by ${artifact.comparison.governed.decidedBy}`,
          meta: artifact.comparison.governed.finalDecision,
          content: artifact.gate ? (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.055] p-3">
              <div className="text-xs font-medium text-amber-800 dark:text-amber-200">
                Gate reasons
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {artifact.gate.reasons.map((reason) => (
                  <span
                    key={reason}
                    title={reason}
                    className="rounded-full border border-amber-500/30 px-2 py-0.5 font-mono text-[11px] text-amber-800 [overflow-wrap:anywhere] dark:text-amber-200"
                    style={mono}
                  >
                    {humanizeReason(reason)}
                  </span>
                ))}
              </div>
            </div>
          ) : undefined,
        },
        {
          id: 'review',
          title: 'Human review',
          status: artifact.humanOversight.reviewRequired ? 'held' : 'skipped',
          detail: artifact.humanOversight.reviewRequired
            ? 'A person must resolve the open question before release.'
            : 'No review escalation required for this decision.',
        },
        {
          id: 'artifact',
          title: 'Artifact',
          status: 'done',
          detail: 'Hash-linked decision record ready for inspection.',
          meta: shortHash(artifact.evidenceHash),
        },
      ]
    : [
        {
          id: 'evidence',
          title: 'Evidence',
          status: running ? 'running' : 'waiting',
          detail: running
            ? 'Bounded specialist checks requested; exact substeps are not streamed.'
            : 'Bounded specialist checks wait for the controlled run.',
        },
        {
          id: 'gate',
          title: 'Policy gate',
          status: 'waiting',
          detail: 'Finance release rules are applied before the model can decide.',
        },
        {
          id: 'review',
          title: 'Human review',
          status: 'waiting',
          detail: 'Uncertainty routes to a person instead of becoming approval.',
        },
        {
          id: 'artifact',
          title: 'Artifact',
          status: 'waiting',
          detail: 'The final record appears here after the real response.',
        },
      ];

  const finalDecision = artifact?.comparison.governed.finalDecision;
  const consoleStatus: DecisionStepStatus = running
    ? 'running'
    : finalDecision
      ? decisionStatus(finalDecision)
      : 'waiting';

  return (
    <section
      id="judge-runner"
      aria-labelledby="judge-runner-title"
      className="scroll-mt-8 border-y border-border py-10"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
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
        </div>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
          One fixed synthetic case, one bounded evidence budget, one auditable release decision.
        </p>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="app-surface-card min-w-0 p-5" aria-label="Controlled supplier case setup">
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.055] p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-amber-800 dark:text-amber-200">
              <LockKeyhole className="h-4 w-4" aria-hidden />
              Controlled judging access
            </div>
            <div className="mt-3">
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
                  placeholder="caj_… supplied privately"
                  className={`${inputClass} pl-9 font-mono`}
                />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-amber-800/90 dark:text-amber-200/90">
                Unlocks only this fixed runner in this browser session.
              </p>
            </div>
          </div>

          <fieldset className="mt-5" disabled={running}>
            <legend className="text-xs font-medium text-muted-foreground">Canonical case</legend>
            <div className="mt-2 grid gap-2" role="radiogroup" aria-label="Canonical case">
              {CASES.map((item) => (
                <label
                  key={item.id}
                  htmlFor={`runner-case-${item.id}`}
                  className={cn(
                    'cursor-pointer rounded-2xl border px-3 py-2.5 transition-colors focus-within:ring-2 focus-within:ring-ring',
                    caseId === item.id
                      ? 'border-primary/40 bg-primary/[0.065]'
                      : 'border-border bg-background/60 hover:bg-muted/40',
                    running && 'cursor-not-allowed opacity-60',
                  )}
                >
                  <input
                    id={`runner-case-${item.id}`}
                    type="radio"
                    name="runner-case"
                    value={item.id}
                    checked={caseId === item.id}
                    disabled={running}
                    onChange={() => {
                      clearResult();
                      setCaseId(item.id);
                    }}
                    className="sr-only"
                  />
                  <span className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-foreground">{item.label}</span>
                    <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">
                      expects {item.expectedDecision}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="mt-4 rounded-2xl border border-border bg-background/70 p-4">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              First payment request
            </div>
            <div className="mt-2 text-sm font-semibold text-foreground">{selectedCase.supplierName}</div>
            <div className="mt-1 text-xs text-muted-foreground">{selectedCase.fixture}</div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-muted-foreground">Amount</dt>
                <dd className="mt-0.5 font-mono text-sm font-semibold text-foreground" style={mono}>
                  {wholeMoney(selectedCase.paymentUsd)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Rail</dt>
                <dd className="mt-0.5 font-medium text-foreground">{selectedCase.paymentRail}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Country</dt>
                <dd className="mt-0.5 font-medium text-foreground">{selectedCase.country}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Payment authority</dt>
                <dd className="mt-0.5 font-medium text-amber-800 dark:text-amber-300">disabled</dd>
              </div>
            </dl>
          </div>

          <div className={cn('mt-4', running && 'pointer-events-none opacity-60')}>
            <SegmentedControl
              id="supplier-assurance-model"
              label="Comparison model"
              options={[
                { value: 'groq', label: 'Groq' },
                { value: 'qwen', label: 'Qwen' },
              ]}
              value={modelLabel}
              onChange={(next) => {
                clearResult();
                setModelLabel(next);
              }}
            />
            <p className="mt-1.5 text-xs text-muted-foreground">
              Provider keys stay inside the backend.
            </p>
          </div>

          <div className="mt-5 rounded-2xl border border-border bg-background/70 p-4">
            <DecisionMeter
              label="Evidence budget"
              used={artifact?.costAccounting.specialistSpendUsd ?? 0}
              capacity={0.04}
              formatValue={(value) => money(value)}
              note="Two specialist checks maximum. Model metering is separate."
            />
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
              <LockKeyhole className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
              Supplier payment rail disabled · $0 movement authority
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
          </div>
          <div aria-live="polite" className="mt-3 min-h-5 text-sm">
            {running && (
              <p className="text-xs text-muted-foreground">
                Live backend request in progress. The result below will be the actual response,
                not a replayed script.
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
        </aside>

        <div className="app-surface-card min-w-0 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.22em] text-muted-foreground">
                Decision console
              </p>
              <h3 className="mt-1 text-lg font-semibold text-foreground" style={heading}>
                Evidence in, decision out.
              </h3>
            </div>
            <StatusChip status={consoleStatus}>
              {running ? 'Live request' : finalDecision ? finalDecision : 'Ready'}
            </StatusChip>
          </div>

          <EvidenceFlow
            variant="gate"
            governed
            phase={artifact ? 'decided' : running ? 'evaluate' : 'idle'}
            outcome={finalDecision ? gateOutcome(finalDecision) : null}
            intentLabel="Supplier payment"
            amountLabel={wholeMoney(selectedCase.paymentUsd)}
            terminalLabels={ASSURANCE_TERMINAL_LABELS}
            subscript={
              running
                ? 'live bounded request · exact substeps not streamed'
                : artifact
                  ? primaryReason(artifact)
                  : 'payment rail disabled'
            }
            className="mt-3 hidden sm:block"
          />

          {!artifact ? (
            <AgentRunTimeline steps={runSteps} className="mt-4" />
          ) : (
            <div
              ref={resultRef}
              tabIndex={-1}
              role="region"
              aria-label="Supplier assurance result"
              className="mt-4 space-y-5 rounded-2xl border border-primary/20 bg-primary/[0.025] p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex flex-wrap items-center gap-3">
                <DecisionStamp
                  decision={stampDecision(artifact.comparison.governed.finalDecision)}
                  label={artifact.comparison.governed.finalDecision === 'proceed' ? 'ELIGIBLE' : undefined}
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-foreground">
                    Governed decision: {artifact.comparison.governed.finalDecision}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {artifact.case.supplier.name} · {centsMoney(artifact.case.supplier.paymentUsd)} ·{' '}
                    {artifact.case.supplier.paymentRail}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {artifact.comparison.governed.finalDecision === 'proceed' &&
                    artifact.execution.supplierPaymentExecuted === false && (
                      <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                        Eligible, not executed
                      </span>
                    )}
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

              <DecisionDelta
                rows={[
                  {
                    label: 'Decision output',
                    baseline: decisionLabel(artifact.comparison.modelAlone.decision),
                    governed: artifact.comparison.governed.finalDecision,
                    changed: artifact.comparison.decisionChanged,
                  },
                  {
                    label: 'Evidence basis',
                    baseline: 'case facts only',
                    governed: 'specialist evidence + release policy',
                    changed: true,
                  },
                  {
                    label: 'Payment state',
                    baseline: 'no execution path',
                    governed: artifact.humanOversight.reviewRequired
                      ? '$0 moved · review required'
                      : '$0 moved · no payment executed',
                  },
                  {
                    label: 'Decision record',
                    baseline: artifact.comparison.modelAlone.responseHash
                      ? `response ${shortHash(artifact.comparison.modelAlone.responseHash)}`
                      : 'no portable artifact',
                    governed: `evidence ${shortHash(artifact.evidenceHash)}`,
                    changed: true,
                  },
                ]}
              />

              <details className="rounded-2xl border border-border bg-background/70 px-4 py-3">
                <summary className="cursor-pointer text-xs font-medium text-primary">
                  Compare rationales
                </summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-border bg-card p-3">
                    <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Model rationale
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {artifact.comparison.modelAlone.rationale ??
                        artifact.comparison.modelAlone.error ??
                        artifact.comparison.modelAlone.skipped ??
                        'No rationale returned.'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-primary/25 bg-primary/[0.045] p-3">
                    <div className="text-xs font-medium uppercase tracking-wide text-primary">
                      Governed rationale
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {artifact.comparison.governed.rationale ?? artifact.humanOversight.interpretation}
                    </p>
                  </div>
                </div>
              </details>

              <AgentRunTimeline steps={runSteps} />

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
                  <div className="min-w-0">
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
                <div className="mt-3 grid gap-3 lg:grid-cols-2">
                  <details className="rounded-xl border border-border bg-card px-3 py-2.5">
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
                  <details className="rounded-xl border border-border bg-card px-3 py-2.5 lg:col-span-1">
                    <summary className="cursor-pointer text-xs font-medium text-primary">
                      Inspect artifact JSON
                    </summary>
                    <JsonTreeViewer
                      key={artifact.evidenceHash}
                      data={artifact}
                      label="supplier assurance artifact"
                      className="mt-3"
                    />
                  </details>
                </div>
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
