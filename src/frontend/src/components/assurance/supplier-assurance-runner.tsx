'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  applyEvent,
  emptyAgentView,
  headlineOf,
  stampOf,
  wholeMoney,
  type AgentView,
  type RunPhase,
  type WireEvent,
} from './agent-model';
import { CASES, type CaseId } from './slip-model';
import { AgentSlipBack, AgentSlipFront } from './release-slip';
import { AgentWorkPanel } from './agent-work-panel';
import styles from './release-slip.module.css';

type Face = 'front' | 'back';

const RUN_URL = '/api/telegraph/supplier-assurance/agent-runs';
const RECORDING_URL = (caseId: string) => `/evidence/agent-runs/${caseId}.json`;

interface Recording {
  recordedAt: string;
  events: WireEvent[];
}

/** Reads an SSE response body into stream events; throws on non-2xx JSON. */
async function* readStream(response: Response): AsyncGenerator<WireEvent> {
  if (!response.ok || !response.body) {
    let message = `request failed with HTTP ${response.status}`;
    try {
      const payload = (await response.json()) as { success?: boolean; error?: string };
      if (payload.error) message = payload.error;
    } catch {
      /* keep the HTTP status message */
    }
    const error = new Error(message) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut = buffer.indexOf('\n\n');
    while (cut >= 0) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      cut = buffer.indexOf('\n\n');
      for (const line of block.split('\n')) {
        if (!line.startsWith('data:')) continue;
        try {
          yield JSON.parse(line.slice(5).trim()) as WireEvent;
        } catch {
          /* ignore malformed event lines */
        }
      }
    }
  }
}

/**
 * Live supplier-agent screen: an agent decides which bounded test checks to
 * buy while the release slip fills in beside it. The endpoint-specific access
 * code is supplied privately through the championship prototype-credentials
 * field, never embedded in the public page; the browser posts it only to the
 * same-origin Next API proxy.
 */
export function SupplierAssuranceRunner() {
  const [phase, setPhase] = useState<RunPhase>('before');
  const [face, setFace] = useState<Face>('front');
  const [judgeToken, setJudgeToken] = useState('');
  const [caseId, setCaseId] = useState<CaseId>('unregistered-supplier');
  const [view, setView] = useState<AgentView>(emptyAgentView);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [copied, setCopied] = useState<'hash' | 'json' | null>(null);
  const [copiedDraft, setCopiedDraft] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const [expired, setExpired] = useState(false);
  const [recording, setRecording] = useState<(Recording & { caseId: string }) | null>(null);
  const [replayedAt, setReplayedAt] = useState<string | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const runIdRef = useRef<string | null>(null);
  const replayTokenRef = useRef(0);

  const selectedCase = useMemo(
    () => CASES.find((item) => item.id === caseId) ?? CASES[0],
    [caseId],
  );
  const codeReady = judgeToken.trim().length >= 12;

  useEffect(() => {
    let cancelled = false;
    fetch(RECORDING_URL(caseId))
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as Recording;
        if (!cancelled && Array.isArray(data.events)) {
          setRecording({ caseId, ...data });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [caseId]);
  const availableRecording = recording?.caseId === caseId ? recording : null;

  useEffect(() => {
    if (phase !== 'running') return;
    const timer = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'finished' && phase !== 'failed') return;
    resultRef.current?.focus({ preventScroll: true });
    document
      .getElementById('judge-runner')
      ?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [phase, view.record]);

  /** Consumes one SSE stream; resolves to the terminal phase it ended in. */
  const consume = async (response: Response): Promise<RunPhase> => {
    let latest = viewRef.current;
    for await (const event of readStream(response)) {
      if (!runIdRef.current) runIdRef.current = event.runId;
      latest = applyEvent(latest, event);
      viewRef.current = latest;
      setView(latest);
    }
    if (latest.failed) return 'failed';
    if (latest.finished) return 'finished';
    if (latest.interrupted) return 'interrupted';
    latest = applyEvent(latest, {
      type: 'run.failed',
      error: 'The connection dropped before the run finished.',
    });
    viewRef.current = latest;
    setView(latest);
    return 'failed';
  };

  const clearRun = () => {
    replayTokenRef.current += 1;
    runIdRef.current = null;
    setView(emptyAgentView());
    setError(null);
    setCopiedDraft(null);
    setCopyFailed(false);
    setCopied(null);
    setExpired(false);
    setReplayedAt(null);
    setFace('front');
    setPhase('before');
  };

  const headers = () => ({
    'content-type': 'application/json',
    accept: 'text/event-stream',
    'x-supplier-assurance-judge-token': judgeToken.trim(),
  });

  const runAgent = async () => {
    replayTokenRef.current += 1;
    runIdRef.current = null;
    setView(emptyAgentView());
    setElapsed(0);
    setPhase('running');
    setError(null);
    setCopiedDraft(null);
    setCopyFailed(false);
    setExpired(false);
    setReplayedAt(null);
    setFace('front');
    try {
      const response = await fetch(RUN_URL, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ caseId }),
      });
      const terminal = await consume(response);
      if (terminal === 'failed') {
        setError(viewRef.current.failed ?? 'agent run failed');
      }
      setPhase(terminal);
    } catch (runError) {
      const status = (runError as { status?: number }).status;
      if (status === 401) {
        setJudgeToken('');
        setError(runError instanceof Error ? runError.message : String(runError));
        setPhase('code');
        return;
      }
      setError(runError instanceof Error ? runError.message : String(runError));
      setPhase('failed');
    }
  };

  const sendAnswer = async (reply: string, noInformation = false) => {
    if (!runIdRef.current) return;
    const waiting = viewRef.current.interrupted;
    setView((current) => ({ ...current, sentAnswer: reply, interrupted: null }));
    setPhase('running');
    try {
      const response = await fetch(`${RUN_URL}/${runIdRef.current}/replies`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ reply, noInformation }),
      });
      const terminal = await consume(response);
      if (terminal === 'failed') {
        setError(viewRef.current.failed ?? 'agent run failed');
      }
      setPhase(terminal);
    } catch (replyError) {
      const status = (replyError as { status?: number }).status;
      if (status === 404) {
        setExpired(true);
        setPhase('interrupted');
        setView((current) => ({ ...current, sentAnswer: null, interrupted: waiting }));
        return;
      }
      setError(replyError instanceof Error ? replyError.message : String(replyError));
      setPhase('failed');
    }
  };

  const replayRecording = async () => {
    if (!availableRecording) return;
    replayTokenRef.current += 1;
    const token = replayTokenRef.current;
    runIdRef.current = null;
    setView(emptyAgentView());
    setElapsed(0);
    setPhase('running');
    setError(null);
    setFace('front');
    setReplayedAt(availableRecording.recordedAt.slice(0, 10));
    const recordedReply =
      availableRecording.events.find((event) => event.type === 'run.record')?.record
        .personReply ?? null;
    let lastAt = 0;
    let latest = viewRef.current;
    for (const event of availableRecording.events) {
      if (replayTokenRef.current !== token) return;
      const gap = lastAt ? Math.min(Math.max(event.at - lastAt, 0), 6000) : 0;
      lastAt = event.at;
      if (gap > 0) await new Promise((resolve) => setTimeout(resolve, gap));
      if (replayTokenRef.current !== token) return;
      latest = applyEvent(latest, event);
      setView(latest);
      if (event.type === 'run.interrupted' && recordedReply) {
        await new Promise((resolve) => setTimeout(resolve, 2500));
        if (replayTokenRef.current !== token) return;
        latest = { ...latest, sentAnswer: recordedReply };
        setView(latest);
      }
    }
    setPhase(latest.finished ? 'finished' : latest.failed ? 'failed' : 'running');
  };

  const copy = async (kind: 'hash' | 'json') => {
    const record = view.record;
    if (!record) return;
    try {
      await navigator.clipboard.writeText(
        kind === 'hash' ? record.evidenceHash : JSON.stringify(record, null, 2),
      );
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(null);
    }
  };

  const copyDraft = async () => {
    const draft = view.draft ?? view.record?.draft ?? null;
    if (!draft) return;
    setCopiedDraft(draft.message);
    try {
      await navigator.clipboard.writeText(draft.message);
      setCopyFailed(false);
    } catch {
      setCopyFailed(true);
    }
  };

  const downloadRecord = () => {
    const record = view.record;
    if (!record) return;
    const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `cognivern-supplier-agent-${record.case.id}-${record.generatedAt.replace(/[:.]/g, '-')}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const headline: [string, string] =
    face === 'back' && view.finished
      ? view.finished.decision === 'hold'
        ? ['Every held payment', ' shows its reasons.']
        : ['Every decision', ' shows its reasons.']
      : phase === 'finished' && view.finished
        ? headlineOf(phase, view, elapsed)
        : phase === 'running' || phase === 'interrupted' || phase === 'failed'
          ? headlineOf(phase, view, elapsed)
          : [`${wholeMoney(selectedCase.paymentUsd)}`, ' is about to leave.'];

  const accentClass =
    phase === 'finished' && view.finished && face === 'front'
      ? stampOf(view.finished.decision).tone === 'stopped'
        ? styles.accentStopped
        : stampOf(view.finished.decision).tone === 'cleared'
          ? styles.accentCleared
          : styles.accentHeld
      : undefined;

  const draft = view.draft ?? view.record?.draft ?? null;
  const showCopyRequest =
    phase === 'finished' &&
    view.finished &&
    view.finished.decision !== 'proceed' &&
    draft !== null;
  const showTray = phase !== 'running' && phase !== 'interrupted' && face === 'front';

  return (
    <section id="judge-runner" aria-label="Release slip demo">
      <main className={styles.mainWide}>
        <h1 className={styles.headline}>
          {accentClass ? <i className={accentClass}>{headline[0]}</i> : headline[0]}
          {headline[1]}
        </h1>

        <div className={styles.agentLayout}>
          <div className={styles.workCol}>
            <AgentWorkPanel
              view={view}
              phase={phase === 'code' ? 'before' : phase}
              elapsed={elapsed}
              payee={selectedCase.supplierName}
              paymentUsd={selectedCase.paymentUsd}
              replayedAt={replayedAt}
              expired={expired}
              onSendAnswer={sendAnswer}
            />
          </div>
          <div className={styles.slipCol}>
            {face === 'front' || !view.record ? (
              <AgentSlipFront
                view={view}
                phase={phase}
                pending={{
                  name: selectedCase.supplierName,
                  country: selectedCase.country,
                  paymentUsd: selectedCase.paymentUsd,
                  paymentRail: selectedCase.paymentRail,
                }}
                regionRef={
                  phase === 'finished' || phase === 'failed' ? resultRef : undefined
                }
              />
            ) : (
              <AgentSlipBack
                view={view}
                copied={copied}
                onCopyHash={() => copy('hash')}
                onCopyJson={() => copy('json')}
                onDownload={downloadRecord}
              />
            )}

            <div className={styles.actions}>
              {phase === 'before' ? (
                <>
                  <div className={styles.row}>
                    <button
                      type="button"
                      className={styles.primary}
                      onClick={() => (codeReady ? runAgent() : setPhase('code'))}
                    >
                      Start the agent
                    </button>
                    {availableRecording ? (
                      <button type="button" className={styles.ghost} onClick={replayRecording}>
                        Watch a recorded run
                      </button>
                    ) : null}
                  </div>
                  <p className={styles.hint}>
                    Who are you actually paying? The agent spends at most $0.05 in test money.
                  </p>
                  {judgeToken.trim() ? (
                    <button
                      type="button"
                      className={styles.changeLink}
                      onClick={() => setPhase('code')}
                    >
                      Change code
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
                      onClick={runAgent}
                    >
                      Start the agent
                    </button>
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
                    The agent buys bounded test-network checks within a $0.05 cap. No supplier payment.
                  </p>
                </>
              ) : null}

              {phase === 'interrupted' ? (
                <button
                  type="button"
                  className={styles.changeLink}
                  onClick={clearRun}
                >
                  Start over
                </button>
              ) : null}

              {phase === 'failed' ? (
                <>
                  <div className={styles.row}>
                    <button type="button" className={styles.primary} onClick={runAgent}>
                      Try again
                    </button>
                    <button type="button" className={styles.ghost} onClick={clearRun}>
                      Start over
                    </button>
                  </div>
                  {error ? <p className={styles.errorText}>{error}</p> : null}
                  <p className={styles.hint}>
                    Runs the agent again within the same $0.05 cap.{' '}
                    <Link href="/supplier-assurance/evidence">
                      See saved examples (not a live result)
                    </Link>
                  </p>
                </>
              ) : null}

              {phase === 'finished' && view.finished && face === 'front' ? (
                <>
                  <div className={styles.row}>
                    {showCopyRequest ? (
                      <button type="button" className={styles.primary} onClick={copyDraft}>
                        {copiedDraft
                          ? copyFailed
                            ? 'Select the text below to copy'
                            : 'Copied. Nothing was sent.'
                          : 'Copy request'}
                      </button>
                    ) : null}
                    <button type="button" className={styles.ghost} onClick={() => setFace('back')}>
                      Turn the slip over ↻
                    </button>
                  </div>
                  {copiedDraft ? <p className={styles.copyText}>{copiedDraft}</p> : null}
                  <p className={styles.hint}>No supplier payment was made.</p>
                </>
              ) : null}

              {face === 'back' && view.record ? (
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
                        clearRun();
                        setCaseId(item.id);
                      }}
                    >
                      {item.tray}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>

      </main>
    </section>
  );
}
