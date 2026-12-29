'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SegmentedControl } from '@/components/primitives/segmented-control';
import {
  CASES,
  copyText,
  finalDecision,
  headlineOf,
  resultActions,
  stampOf,
  wholeMoney,
  type CaseId,
  type ModelLabel,
  type RunnerArtifact,
} from './slip-model';
import { SlipBack, SlipFront } from './release-slip';
import styles from './release-slip.module.css';

type Phase = 'before' | 'code' | 'running' | 'result' | 'failed';
type Face = 'front' | 'back';

const MODEL_OPTIONS = [
  { value: 'groq' as ModelLabel, label: 'Groq' },
  { value: 'qwen' as ModelLabel, label: 'Qwen' },
];

/**
 * Controlled judge runner rendered as a payment release slip. The
 * endpoint-specific access code is supplied privately through the
 * championship prototype-credentials field, never embedded in the public
 * page; the browser posts it only to the same-origin Next API proxy, which
 * forwards it to the backend for this bounded workflow.
 */
export function SupplierAssuranceRunner() {
  const [phase, setPhase] = useState<Phase>('before');
  const [face, setFace] = useState<Face>('front');
  const [judgeToken, setJudgeToken] = useState('');
  const [caseId, setCaseId] = useState<CaseId>('unregistered-supplier');
  const [modelLabel, setModelLabel] = useState<ModelLabel>('groq');
  const [artifact, setArtifact] = useState<RunnerArtifact | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [copied, setCopied] = useState<'hash' | 'json' | null>(null);
  const [copiedNote, setCopiedNote] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);

  const selectedCase = useMemo(
    () => CASES.find((item) => item.id === caseId) ?? CASES[0],
    [caseId],
  );
  const codeReady = judgeToken.trim().length >= 12;

  useEffect(() => {
    if (phase !== 'running') return;
    const timer = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'result' && phase !== 'failed') return;
    resultRef.current?.focus({ preventScroll: true });
    document
      .getElementById('judge-runner')
      ?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [phase, artifact]);

  const clearResult = () => {
    setArtifact(null);
    setError(null);
    setCopiedNote(null);
    setCopyFailed(false);
    setCopied(null);
    setFace('front');
    setPhase('before');
  };

  const runWorkflow = async () => {
    setElapsed(0);
    setPhase('running');
    setError(null);
    setArtifact(null);
    setCopiedNote(null);
    setCopyFailed(false);
    setFace('front');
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
        const message =
          payload.success === false && payload.error
            ? payload.error
            : `runner request failed with HTTP ${response.status}`;
        if (response.status === 401) {
          setJudgeToken('');
          setError(message);
          setPhase('code');
          return;
        }
        throw new Error(message);
      }
      setArtifact(payload.data);
      setPhase('result');
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : String(runError));
      setPhase('failed');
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

  const copyNote = async () => {
    if (!artifact) return;
    const text = copyText(artifact);
    setCopiedNote(text);
    try {
      await navigator.clipboard.writeText(text);
      setCopyFailed(false);
    } catch {
      setCopyFailed(true);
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

  const headline: [string, string] =
    face === 'back' && artifact
      ? finalDecision(artifact) === 'hold'
        ? ['Every held payment', ' shows its reasons.']
        : ['Every decision', ' shows its reasons.']
      : phase === 'result' && artifact
      ? headlineOf(artifact)
      : phase === 'running'
        ? ['Checking before it leaves…', ` ${elapsed}s`]
        : phase === 'failed'
          ? ['The check didn’t finish.', '']
          : [`${wholeMoney(selectedCase.paymentUsd)}`, ' is about to leave.'];

  const accentClass =
    phase === 'result' && artifact && face === 'front'
      ? stampOf(artifact).tone === 'stopped'
          ? styles.accentStopped
          : stampOf(artifact).tone === 'cleared'
            ? styles.accentCleared
            : styles.accentHeld
      : undefined;

  const actions = phase === 'result' && artifact ? resultActions(artifact) : [];
  const showTray = phase !== 'running' && face === 'front';

  return (
    <section id="judge-runner" aria-label="Release slip demo">
      <main className={styles.main}>
        <h1 className={styles.headline}>
          {accentClass ? <i className={accentClass}>{headline[0]}</i> : headline[0]}
          {headline[1]}
        </h1>

        {face === 'front' || !artifact ? (
          <SlipFront
            artifact={artifact}
            mode={phase === 'running' ? 'running' : phase === 'failed' ? 'failed' : phase === 'result' ? 'result' : 'before'}
            pending={{
              name: selectedCase.supplierName,
              country: selectedCase.country,
              paymentUsd: selectedCase.paymentUsd,
              paymentRail: selectedCase.paymentRail,
            }}
            regionRef={phase === 'result' || phase === 'failed' ? resultRef : undefined}
          />
        ) : (
          <SlipBack
            artifact={artifact}
            copied={copied}
            onCopyHash={() => copy('hash')}
            onCopyJson={() => copy('json')}
            onDownload={downloadArtifact}
          />
        )}

        <div className={styles.actions}>
          {phase === 'before' ? (
            <>
              <div className={styles.row}>
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() => (codeReady ? runWorkflow() : setPhase('code'))}
                >
                  Check before release
                </button>
              </div>
              <p className={styles.hint}>
                Who are you actually paying? Checks cost at most $0.04 in test money.
              </p>
              {judgeToken.trim() ? (
                <button
                  type="button"
                  className={styles.changeLink}
                  onClick={() => setPhase('code')}
                >
                  Change model or code
                </button>
              ) : null}
            </>
          ) : null}

          {phase === 'code' ? (
            <>
              <div className={styles.row}>
                <input
                  id="runner-api-key"
                  type="password"
                  className={styles.codeInput}
                  placeholder="Access code"
                  autoComplete="off"
                  value={judgeToken}
                  onChange={(event) => setJudgeToken(event.target.value)}
                  aria-label="Access code"
                />
                <button
                  type="button"
                  className={styles.primary}
                  disabled={!codeReady}
                  onClick={runWorkflow}
                >
                  Start check
                </button>
              </div>
              <div className={styles.row}>
                <span className={styles.trayLabel}>AI model</span>
                <span className={styles.modelWrap}>
                  <SegmentedControl
                    id="runner-model"
                    ariaLabel="Judge model"
                    options={MODEL_OPTIONS}
                    value={modelLabel}
                    onChange={setModelLabel}
                  />
                </span>
                <button
                  type="button"
                  className={styles.ghost}
                  onClick={() => setPhase('before')}
                >
                  Back
                </button>
              </div>
              {error ? <p className={styles.errorText}>{error}</p> : null}
              <p className={styles.hint}>
                Up to two $0.02 testnet evidence checks, plus model usage. No supplier payment.
              </p>
            </>
          ) : null}

          {phase === 'running' ? (
            <p className={styles.hint}>Sanctions list and company registry. No money moves.</p>
          ) : null}

          {phase === 'failed' ? (
            <>
              <div className={styles.row}>
                <button type="button" className={styles.primary} onClick={runWorkflow}>
                  Try again
                </button>
              </div>
              {error ? <p className={styles.errorText}>{error}</p> : null}
              <p className={styles.hint}>
                Runs the check again, up to $0.04 in test money.{' '}
                <Link href="/supplier-assurance/evidence">
                  See saved examples (not a live result)
                </Link>
              </p>
            </>
          ) : null}

          {phase === 'result' && artifact && face === 'front' ? (
            <>
              <div className={styles.row}>
                {actions.map((action) =>
                  action.kind === 'flip' ? (
                    <button
                      key={action.kind}
                      type="button"
                      className={styles.ghost}
                      onClick={() => setFace('back')}
                    >
                      {action.label}
                    </button>
                  ) : action.kind === 'retry' ? (
                    <button
                      key={action.kind}
                      type="button"
                      className={styles.primary}
                      onClick={runWorkflow}
                    >
                      {action.label}
                    </button>
                  ) : (
                    <button
                      key={action.kind}
                      type="button"
                      className={styles.primary}
                      onClick={copyNote}
                    >
                      {copiedNote
                        ? copyFailed
                          ? 'Select the text below to copy'
                          : 'Copied. Nothing was sent.'
                        : action.label}
                    </button>
                  ),
                )}
              </div>
              {copiedNote ? <p className={styles.copyText}>{copiedNote}</p> : null}
              <p className={styles.hint}>
                {actions[0]?.hint ?? 'No supplier payment was made.'}
              </p>
            </>
          ) : null}

          {phase === 'result' && artifact && face === 'back' ? (
            <div className={styles.row}>
              <button type="button" className={styles.ghost} onClick={() => setFace('front')}>
                ↺ Turn back
              </button>
            </div>
          ) : null}

          {showTray ? (
            <div className={styles.tray} aria-label="Other sample cases">
              <span>Other slips:</span>
              {CASES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-active={item.id === caseId}
                  onClick={() => {
                    clearResult();
                    setCaseId(item.id);
                  }}
                >
                  {item.tray}
                </button>
              ))}

            </div>
          ) : null}
        </div>
      </main>
    </section>
  );
}
