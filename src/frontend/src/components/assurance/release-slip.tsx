'use client';

import type { RefObject } from 'react';
import { RecordSeal } from '@/components/primitives/record-seal';
import { JsonTreeViewer } from '@/components/primitives/decision-ops';
import {
  attestationLine,
  backRows,
  evidenceFreshnessLine,
  modelAloneLine,
  nextActionLine,
  money,
  serialOf,
  signatureLine,
  slipRows,
  stampOf,
  stubStatus,
  wholeMoney,
  type AgentView,
  type RunPhase,
  type SlipTone,
} from './agent-model';
import { COUNTRY_NAMES } from './slip-model';
import styles from './release-slip.module.css';

function valueClass(tone: SlipTone): string {
  if (tone === 'good') return `${styles.value} ${styles.valueGood}`;
  if (tone === 'bad') return `${styles.value} ${styles.valueBad}`;
  return styles.value;
}

function CheckRow({ label, text, tone }: { label: string; text: string; tone?: SlipTone }) {
  return (
    <div className={styles.check}>
      <span>{label}</span>
      <span className={styles.dots} aria-hidden />
      <span className={valueClass(tone ?? 'neutral')}>{text}</span>
    </div>
  );
}

function SlipBand() {
  const paths: string[] = [];
  for (let j = 0; j < 9; j++) {
    let d = 'M0 15';
    for (let x = 0; x <= 700; x += 4) {
      d += `L${x} ${(15 + 11 * Math.sin(x / 26 + j * 0.7) * Math.cos(x / 131 + j * 0.2)).toFixed(1)}`;
    }
    paths.push(d);
  }
  return (
    <svg className={styles.band} viewBox="0 0 700 30" preserveAspectRatio="none" aria-hidden>
      {paths.map((d, i) => (
        <path key={i} d={d} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

function Stamp({ decision }: { decision: 'hold' | 'reject' | 'proceed' }) {
  const stamp = stampOf(decision);
  const toneClass =
    stamp.tone === 'stopped'
      ? styles.stampStopped
      : stamp.tone === 'cleared'
        ? styles.stampCleared
        : styles.stampHeld;
  return (
    <svg
      className={`${styles.stamp} ${toneClass}`}
      viewBox="0 0 260 110"
      role="img"
      aria-label={`Decision: ${stamp.word}`}
    >
      <filter id="slip-ink" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency=".75"
          numOctaves="3"
          seed="7"
          result="n"
        />
        <feColorMatrix
          in="n"
          type="matrix"
          values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -9 5.6"
          result="m"
        />
        <feComposite in="SourceGraphic" in2="m" operator="in" result="c" />
        <feDisplacementMap in="c" in2="n" scale="3" />
      </filter>
      <g filter="url(#slip-ink)" fill="none" stroke="currentColor">
        <rect x="5" y="5" width="250" height="100" rx="8" strokeWidth="7" />
        <rect x="15" y="15" width="230" height="80" rx="3" strokeWidth="2" />
        <text
          x="130"
          y="67"
          textAnchor="middle"
          fill="currentColor"
          stroke="none"
          textLength={stamp.word.length > 4 ? 205 : undefined}
          lengthAdjust="spacingAndGlyphs"
          style={{
            font: "700 52px var(--font-jetbrains-mono), monospace",
            letterSpacing: 10,
          }}
        >
          {stamp.word}
        </text>
        <text
          x="130"
          y="86"
          textAnchor="middle"
          fill="currentColor"
          stroke="none"
          style={{
            font: "700 10px var(--font-jetbrains-mono), monospace",
            letterSpacing: 3,
          }}
        >
          {stamp.line}
        </text>
      </g>
    </svg>
  );
}

export function AgentSlipFront({
  view,
  phase,
  pending,
  regionRef,
}: {
  view: AgentView;
  phase: RunPhase;
  pending: { name: string; country: string; paymentUsd: number; paymentRail: string };
  regionRef?: RefObject<HTMLDivElement | null>;
}) {
  const running = phase === 'running' || phase === 'interrupted';
  const result = phase === 'finished' && view.finished;
  const failed = phase === 'failed';
  const record = view.record;
  const supplier = record?.case.supplier ?? pending;
  const country = COUNTRY_NAMES[supplier.country] ?? supplier.country;
  const torn = Boolean(result && view.finished?.decision === 'proceed');
  const alone = result ? modelAloneLine(view) : null;
  const rows = slipRows(view);
  const signature = signatureLine(phase, view);

  return (
    <div
      className={`${styles.face} ${styles.front} ${running ? styles.checking : ''} ${result ? styles.result : ''}`}
      ref={regionRef}
      {...(result || failed
        ? { role: 'region' as const, 'aria-label': 'Supplier assurance result', tabIndex: -1 }
        : {})}
    >
      <div>
        <SlipBand />
        <div className={styles.body}>
          <div className={styles.top}>
            <div className={styles.label}>
              Payment release slip · {supplier.paymentRail.replace(/\s+wire$/i, '')} · first payment
            </div>
            <div className={styles.label} style={{ whiteSpace: 'nowrap' }}>
              {serialOf(record)}
            </div>
          </div>
          <div className={styles.label}>Pay to</div>
          <div className={styles.payee}>
            <span className={styles.payeeName}>{supplier.name}</span>
            <small>{country}</small>
          </div>

          <div className={styles.sum}>
            <div className={styles.words}>Forty-eight thousand US dollars</div>
            <div className={styles.figure}>{wholeMoney(supplier.paymentUsd)}</div>
          </div>

          <div className={styles.checks}>
            {rows.map((row) => (
              <CheckRow
                key={`${row.key}:${row.text}`}
                label={row.label}
                text={row.text}
                tone={row.tone}
              />
            ))}
          </div>

          {alone ? (
            <p className={styles.pencil}>
              {alone.struck ? (
                <>
                  {alone.text} “<s>{alone.struck}</s>”
                </>
              ) : (
                alone.text
              )}
            </p>
          ) : null}

          <div className={styles.sign}>
            <div className={styles.sigLine}>
              <em key={signature}>{signature}</em>
              <div className={styles.label}>Released by</div>
            </div>
          </div>

          {result ? <Stamp decision={view.finished!.decision} /> : null}
        </div>
      </div>

      <div className={`${styles.stub} ${torn ? styles.torn : ''}`}>
        <div className={styles.label}>Release stub</div>
        <div className={styles.figure}>{wholeMoney(supplier.paymentUsd)}</div>
        {record ? (
          <RecordSeal
            hash={record.evidenceHash}
            className={styles.seal}
            title="Record seal drawn from this slip's hash"
          />
        ) : (
          <svg className={styles.seal} viewBox="-60 -60 120 120" aria-hidden>
            <circle className={styles.emptySeal} r="54" />
          </svg>
        )}
        <div className={`${styles.status} ${torn ? styles.statusCleared : ''}`}>
          {stubStatus(phase, view)}
        </div>
        <p className={styles.note}>
          {record
            ? 'Seal drawn from this record’s hash.'
            : failed
              ? 'No record was produced.'
              : 'The money stays attached until the checks are in.'}
        </p>
      </div>

      <div className={styles.scan} aria-hidden />
    </div>
  );
}

export function AgentSlipBack({
  view,
  copied,
  onCopyHash,
  onCopyJson,
  onDownload,
}: {
  view: AgentView;
  copied: 'hash' | 'json' | null;
  onCopyHash: () => void;
  onCopyJson: () => void;
  onDownload: () => void;
}) {
  const record = view.record;
  if (!record) return null;
  const attestation = attestationLine(record);
  const nextAction = nextActionLine(view);
  const freshness = evidenceFreshnessLine(record);
  const fullyPriced = record.costAccounting.coverage === 'all_priced';
  const modelCost = fullyPriced ? money(record.costAccounting.modelCostUsd) : 'Incomplete';
  const totalLabel = fullyPriced ? 'Measured total' : 'Known subtotal';

  return (
    <div className={`${styles.face} ${styles.back}`}>
      <div className={styles.backTitle}>
        <span>How we decided</span>
        <span className={styles.label}>Back of slip · {serialOf(record)}</span>
      </div>

      <ol className={styles.backList}>
        {backRows(view).map((row, i) => (
          <li key={i}>
            <b>{String(i + 1).padStart(2, '0')}</b>
            <span>{row.text}</span>
            <span>{row.right}</span>
          </li>
        ))}
      </ol>

      {view.finished && view.finished.reasons.length > 0 ? (
        <div className={styles.chips} aria-label="Agent reasons">
          {view.finished.reasons.map((reason, i) => (
            <span key={i} className={styles.chip}>
              {reason.text}
            </span>
          ))}
        </div>
      ) : null}

      {nextAction ? (
        <div className={styles.nextAction}>
          <span>Next action</span>
          <p>{nextAction}</p>
        </div>
      ) : null}

      <div className={styles.costGrid}>
        <div className={styles.costCell}>
          <div className={styles.costLabel}>Evidence spend</div>
          <div className={styles.costValue}>{money(record.costAccounting.specialistSpendUsd)}</div>
        </div>
        <div className={styles.costCell}>
          <div className={styles.costLabel}>Model meter</div>
          <div className={styles.costValue}>{modelCost}</div>
        </div>
        <div className={styles.costCell}>
          <div className={styles.costLabel}>{totalLabel}</div>
          <div className={styles.costValue}>{money(record.costAccounting.totalMeasuredUsd)}</div>
        </div>
        {!fullyPriced ? (
          <p className={styles.partial}>
            Some model costs are unknown. The subtotal includes only recorded charges.
          </p>
        ) : null}
      </div>

      <div className={styles.proof}>
        <RecordSeal hash={record.evidenceHash} className={styles.seal} title="Record seal" />
        <div>
          <div className={styles.label}>This seal is drawn from the record’s hash</div>
          <div className={styles.hash}>{record.evidenceHash}</div>
          {attestation ? <p className={styles.note}>{attestation}</p> : null}
          <p className={styles.note}>{freshness}</p>
          <div className={styles.actionsRow}>
            <button type="button" className={styles.paperButton} onClick={onCopyHash}>
              {copied === 'hash' ? 'Copied' : 'Copy hash'}
            </button>
            <button type="button" className={styles.paperButton} onClick={onCopyJson}>
              {copied === 'json' ? 'Copied' : 'Copy JSON'}
            </button>
            <button type="button" className={styles.paperButton} onClick={onDownload}>
              Download
            </button>
          </div>
        </div>
      </div>

      <div className={styles.label} style={{ marginTop: 16 }}>
        What this does not prove
      </div>
      <ul className={styles.boundaries}>
        {record.boundaries.map((boundary, i) => (
          <li key={i}>{boundary}</li>
        ))}
        {record.attestation ? (
          <li>Signer trust level: {record.attestation.trustLevel}</li>
        ) : null}
      </ul>

      <details className={styles.details}>
        <summary>Inspect artifact JSON</summary>
        <div className={styles.detailsBody}>
          <JsonTreeViewer data={record} />
        </div>
      </details>
    </div>
  );
}
