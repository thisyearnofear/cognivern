'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  centsMoney,
  checkChips,
  citeLabel,
  money,
  ms,
  screenerName,
  specialistName,
  toolTitle,
  type AgentView,
  type CheckSummary,
  type Person,
  type ToolItem,
} from './agent-model';
import styles from './release-slip.module.css';

/** 3x3 pixel-grid loader: cells light up in a chevron wave, our colours. */
export function PixelLoader() {
  return (
    <span className={styles.pxGrid} aria-hidden>
      {Array.from({ length: 9 }, (_, i) => {
        const row = Math.floor(i / 3);
        const col = i % 3;
        const rank = col + Math.abs(1 - row);
        return <i key={i} style={{ animationDelay: `${rank * 110}ms` }} />;
      })}
    </span>
  );
}

function chipClass(tone: string): string {
  if (tone === 'good') return `${styles.checkChip} ${styles.checkChipGood}`;
  if (tone === 'bad') return `${styles.checkChip} ${styles.checkChipBad}`;
  return styles.checkChip;
}

function stepTone(check?: CheckSummary): 'good' | 'bad' | 'neutral' {
  if (!check) return 'neutral';
  if (check.screen === 'hit' || check.screen === 'review' || check.screen === 'unaccepted') {
    return 'bad';
  }
  return check.accepted ? 'good' : 'neutral';
}

function StepIcon({ tone }: { tone: 'good' | 'bad' | 'neutral' }) {
  return (
    <span
      className={`${styles.stepIcon} ${
        tone === 'good' ? styles.stepGood : tone === 'bad' ? styles.stepBad : ''
      }`}
      aria-hidden
    >
      {tone === 'bad' ? '!' : tone === 'good' ? '✓' : '·'}
    </span>
  );
}

/** One compact row per finished step: icon, title, chips, cost; expands to detail. */
function SummaryCheckRow({ item }: { item: ToolItem }) {
  const check = item.check;
  const action = item.action;
  return (
    <li className={styles.workItem}>
      <details className={styles.workDetails}>
        <summary className={styles.summaryRow}>
          <StepIcon tone={stepTone(check)} />
          <span className={styles.workTitle}>{toolTitle(item)}</span>
          {check ? (
            <span className={styles.summaryChips}>
              {checkChips(check).map((chip) => (
                <span key={chip.text} className={chipClass(chip.tone)}>
                  {chip.text}
                </span>
              ))}
            </span>
          ) : null}
          {item.costUsd !== null && item.costUsd !== undefined ? (
            <span className={styles.workMeta}>{money(item.costUsd)}</span>
          ) : null}
        </summary>
        <div className={styles.workDetailsBody}>
          <p className={styles.workWhy}>“{action.why}”</p>
          {check ? (
            <>
              <div>searched: {check.searchName}</div>
              <div>screener: {screenerName(check.screenProvider)}</div>
              <div>specialist: {specialistName(check.kind)}</div>
              {check.signals.length ? <div>signals: {check.signals.join(', ')}</div> : null}
            </>
          ) : null}
        </div>
      </details>
    </li>
  );
}

function CheckToolRow({ item }: { item: ToolItem }) {
  const action = item.action;
  const details =
    action.tool === 'check_registry' || action.tool === 'verify_vendor'
      ? item.check
        ? {
            searched: item.check.searchName,
            screener: screenerName(item.check.screenProvider),
            specialist: specialistName(item.check.kind),
            signals: item.check.signals,
          }
        : null
      : null;
  return (
    <li className={styles.workItem}>
      <div className={styles.workRow}>
        <span className={styles.workTitle}>
          {item.running ? <PixelLoader /> : null}
          {toolTitle(item)}
        </span>
        {!item.running ? (
          <span className={styles.workMeta}>
            {item.costUsd !== null && item.costUsd !== undefined ? `${money(item.costUsd)}` : ''}
            {item.latencyMs !== undefined ? ` · ${ms(item.latencyMs)}` : ''}
          </span>
        ) : null}
      </div>
      <p className={styles.workWhy}>“{action.why}”</p>
      {item.check ? (
        <div className={styles.chips}>
          {checkChips(item.check).map((chip) => (
            <span key={chip.text} className={chipClass(chip.tone)}>
              {chip.text}
            </span>
          ))}
        </div>
      ) : null}
      {details ? (
        <details className={styles.workDetails}>
          <summary>Details</summary>
          <div className={styles.workDetailsBody}>
            <div>searched: {details.searched}</div>
            <div>screener: {details.screener}</div>
            <div>specialist: {details.specialist}</div>
            {details.signals.length ? <div>signals: {details.signals.join(', ')}</div> : null}
          </div>
        </details>
      ) : null}
    </li>
  );
}

function InterruptCard({
  who,
  question,
  sentAnswer,
  recordedAnswer,
  replayed,
  expired,
  onSend,
}: {
  who: Person;
  question: string;
  sentAnswer: string | null;
  recordedAnswer: string | null;
  replayed: boolean;
  expired: boolean;
  onSend: (reply: string, noInformation?: boolean) => void;
}) {
  const [text, setText] = useState('');
  const areaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!sentAnswer && !recordedAnswer && !replayed) areaRef.current?.focus();
  }, [sentAnswer, recordedAnswer, replayed]);
  const answer = recordedAnswer ?? sentAnswer;
  const whoLabel = who.charAt(0).toUpperCase() + who.slice(1);
  return (
    <li className={`${styles.workItem} ${styles.askCard}`}>
      <div className={styles.workTitle}>Asking {who}</div>
      <p className={styles.askQuestion}>{question}</p>
      {replayed ? (
        answer ? <p className={styles.askAnswer}>{whoLabel} answered: {answer}</p> : null
      ) : answer ? (
        <p className={styles.askAnswer}>You answered: {answer}</p>
      ) : (
        <>
          <p className={styles.workWhy}>You’re playing {who}. Answer to resume the agent.</p>
          <textarea
            ref={areaRef}
            className={styles.askInput}
            maxLength={200}
            rows={2}
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-label={`Answer as ${who}`}
          />
          <div className={styles.askActions}>
            <button
              type="button"
              className={styles.primary}
              disabled={!text.trim()}
              onClick={() => onSend(text.trim())}
            >
              Send answer
            </button>
            <button
              type="button"
              className={styles.ghost}
              onClick={() => onSend('We only have the name on the invoice.', true)}
            >
              We don’t have it
            </button>
          </div>
          {expired ? <p className={styles.errorText}>This run expired. Start again.</p> : null}
        </>
      )}
    </li>
  );
}

function DraftCard({ to, message }: { to: Person; message: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <li className={`${styles.workItem} ${styles.draftCard}`}>
      <div className={styles.workTitle}>Drafted a message to {to}</div>
      <p className={styles.askQuestion}>{message}</p>
      <div className={styles.askActions}>
        <button
          type="button"
          className={styles.paperButton}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(message);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
        <span className={styles.workMeta}>Not sent</span>
      </div>
    </li>
  );
}

export function AgentWorkPanel({
  view,
  phase,
  elapsed,
  payee,
  paymentUsd,
  replayedAt,
  expired,
  onSendAnswer,
}: {
  view: AgentView;
  phase: 'before' | 'running' | 'interrupted' | 'finished' | 'failed';
  elapsed: number;
  payee: string;
  paymentUsd: number;
  replayedAt: string | null;
  expired: boolean;
  onSendAnswer: (reply: string, noInformation?: boolean) => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const settled = phase === 'finished' && view.finished !== null;
  /* Auto-follow on every commit: cards appear on state flags, not only on new
     tool items, so an item-count dep misses them. */
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    list.scrollTop = settled ? 0 : list.scrollHeight;
  });

  const record = view.record;
  const draft = view.draft ?? record?.draft ?? null;

  return (
    <div className={styles.workPanel}>
      <div className={styles.workHead}>
        <div className={styles.workGoal}>
          Goal: can we release ${paymentUsd.toLocaleString('en-US')} to {payee}?
        </div>
        <div className={styles.workHeadRow}>
          {phase === 'running' || phase === 'interrupted' ? (
            <span className={styles.workMeta} aria-label="elapsed">
              {elapsed}s
            </span>
          ) : null}
          <span className={styles.workMeta}>
            {centsMoney(view.budget.spentUsd)} of {centsMoney(view.budget.capUsd)}
          </span>
          <span className={styles.budgetTrack} aria-hidden>
            <i
              style={{
                width: `${Math.min(100, (view.budget.spentUsd / Math.max(view.budget.capUsd, 0.01)) * 100)}%`,
              }}
            />
          </span>
          {replayedAt ? (
            <span className={styles.recBadge}>Recorded run · {replayedAt}</span>
          ) : null}
        </div>
      </div>

      {settled ? (
        <div className={styles.settleLine}>
          Worked for {record ? ms(record.durationMs) : `${elapsed}s`} ·{' '}
          {record ? record.agent.turns : view.tools.length} steps ·{' '}
          {centsMoney(view.budget.spentUsd)}
        </div>
      ) : null}

      {phase === 'before' ? (
        <ul className={styles.workIntro}>
          <li>Give the agent one job.</li>
          <li>It chooses which checks to buy, asks you when it’s stuck, and drafts the next step.</li>
          <li>Only the release policy can clear a payment.</li>
        </ul>
      ) : null}

      <ul className={styles.workList} ref={listRef} aria-live="polite">
        {view.baseline ? (
          <li className={styles.workItem}>
            <span className={styles.workMeta}>The AI on its own says: {view.baseline}</span>
          </li>
        ) : null}

        {view.tools.map((item) => {
          if (item.tool === 'finish') return null;
          if (item.tool === 'check_registry' || item.tool === 'verify_vendor') {
            return settled ? (
              <SummaryCheckRow key={item.callId} item={item} />
            ) : (
              <CheckToolRow key={item.callId} item={item} />
            );
          }
          if (item.tool === 'ask_person') {
            const show =
              view.interrupted !== null ||
              view.sentAnswer !== null ||
              view.record?.personReply;
            if (!show) return null;
            if (settled) {
              const who =
                item.action.tool === 'ask_person' ? item.action.who : 'procurement';
              const question =
                view.interrupted?.question ??
                (item.action.tool === 'ask_person' ? item.action.question : '');
              const answer = view.record?.personReply ?? view.sentAnswer;
              const whoLabel = who.charAt(0).toUpperCase() + who.slice(1);
              return (
                <li key={item.callId} className={styles.workItem}>
                  <details className={styles.workDetails}>
                    <summary className={styles.summaryRow}>
                      <StepIcon tone="neutral" />
                      <span className={styles.workTitle}>Asked {who}</span>
                      {answer ? (
                        <span className={styles.workMeta}>
                          {replayedAt !== null ? whoLabel : 'You'} answered: {answer}
                        </span>
                      ) : null}
                    </summary>
                    <div className={styles.workDetailsBody}>
                      <p className={styles.workWhy}>“{question}”</p>
                      {answer ? <div>{answer}</div> : null}
                    </div>
                  </details>
                </li>
              );
            }
            return (
              <InterruptCard
                key={item.callId}
                who={item.action.tool === 'ask_person' ? item.action.who : 'procurement'}
                question={
                  view.interrupted?.question ??
                  (item.action.tool === 'ask_person' ? item.action.question : '')
                }
                sentAnswer={view.sentAnswer}
                recordedAnswer={view.record?.personReply ?? null}
                replayed={replayedAt !== null}
                expired={expired}
                onSend={onSendAnswer}
              />
            );
          }
          return null;
        })}

        {settled && draft ? (
          <li className={`${styles.workItem} ${styles.draftCard}`}>
            <div className={styles.workTitle}>Drafted a message to {draft.to}</div>
            <details className={styles.draftFold}>
              <summary>
                <span className={styles.clamp2}>{draft.message}</span>
              </summary>
              <p className={styles.askQuestion}>{draft.message}</p>
            </details>
            <span className={styles.workMeta}>Not sent</span>
          </li>
        ) : null}

        {!settled
          ? view.tools.map((item) =>
              item.tool === 'draft_request' && item.action.tool === 'draft_request' ? (
                <DraftCard key={item.callId} to={item.action.to} message={item.action.message} />
              ) : null,
            )
          : null}

        {view.thinking ? (
          <li className={styles.workItem}>
            <span className={styles.workTitle}>
              <PixelLoader />
              <span className={styles.shimmer}>Deciding the next step</span>
              <span className={styles.workMeta}>{elapsed}s</span>
            </span>
          </li>
        ) : null}

        {view.finished ? (
          <li className={styles.workItem}>
            {settled ? (
              <details className={styles.workDetails}>
                <summary>Why</summary>
                <ul className={styles.reasonList}>
                  {view.finished.reasons.map((reason, i) => (
                    <li key={i}>
                      {reason.text}
                      {reason.cites.length ? (
                        <span className={styles.citeChips}>
                          {reason.cites.map((cite) => (
                            <span key={cite} className={styles.checkChip}>
                              {citeLabel(cite, replayedAt !== null)}
                            </span>
                          ))}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </details>
            ) : (
              <>
                <div className={styles.workTitle}>Finished</div>
                <ul className={styles.reasonList}>
                  {view.finished.reasons.map((reason, i) => (
                    <li key={i}>
                      {reason.text}
                      {reason.cites.length ? (
                        <span className={styles.citeChips}>
                          {reason.cites.map((cite) => (
                            <span key={cite} className={styles.checkChip}>
                              {citeLabel(cite, replayedAt !== null)}
                            </span>
                          ))}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </li>
        ) : null}

        {view.finished?.mode === 'rules' ? (
          <li className={styles.workItem}>
            <span className={styles.workMeta}>
              Rule mode: the model was unavailable, so the fixed checklist ran.
            </span>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
