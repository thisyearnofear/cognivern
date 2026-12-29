'use client';

import { RecordSeal } from '@/components/primitives/record-seal';
import { JsonTreeViewer } from '@/components/primitives/decision-ops';
import {
  COUNTRY_NAMES,
  attestationLine,
  backRows,
  humanReason,
  isFullyPriced,
  modelAloneLine,
  money,
  reasonsOf,
  sanctionsValue,
  serialOf,
  signatureOf,
  stampOf,
  stepValue,
  stubStatusOf,
  wholeMoney,
  type RunnerArtifact,
  type SlipTone,
} from './slip-model';
import styles from './release-slip.module.css';

export type FrontMode = 'before' | 'running' | 'failed' | 'result';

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

function Stamp({ artifact }: { artifact: RunnerArtifact }) {
  const stamp = stampOf(artifact);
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

export function SlipFront({
  artifact,
  mode,
  pending,
  regionRef,
}: {
  artifact: RunnerArtifact | null;
  mode: FrontMode;
  pending: { name: string; country: string; paymentUsd: number; paymentRail: string };
  regionRef?: React.RefObject<HTMLDivElement | null>;
}) {
  const checking = mode === 'running';
  const result = mode === 'result' && artifact;
  const failed = mode === 'failed';
  const supplier = artifact?.case.supplier ?? pending;
  const country = COUNTRY_NAMES[supplier.country] ?? supplier.country;
  const torn = result && stubStatusOf(artifact) === 'Cleared · not sent';
  const alone = result ? modelAloneLine(artifact) : null;

  return (
    <div
      className={`${styles.face} ${styles.front} ${checking ? styles.checking : ''} ${result ? styles.result : ''}`}
      ref={regionRef}
      {...(result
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
              {serialOf(result ? artifact : null)}
            </div>
          </div>
          <div className={styles.label}>Pay to</div>
          <div className={styles.payee}>
            {supplier.name}
            <small>{country}</small>
          </div>

          <div className={styles.sum}>
            <div className={styles.words}>Forty-eight thousand US dollars</div>
            <div className={styles.figure}>
              {wholeMoney(supplier.paymentUsd)}
            </div>
          </div>

          <div className={styles.checks}>
            {result ? (
              <>
                <CheckRow
                  label="Sanctions list"
                  text={sanctionsValue(artifact).text}
                  tone={sanctionsValue(artifact).tone}
                />
                {artifact.evidence.steps.map((step) => (
                  <CheckRow
                    key={step.step}
                    label={step.step === 1 ? 'Company registry' : 'Vendor check'}
                    text={stepValue(step, artifact).text}
                    tone={stepValue(step, artifact).tone}
                  />
                ))}
                {artifact.evidence.steps.length === 0 && (
                  <CheckRow label="Company registry" text="no answer" />
                )}
              </>
            ) : failed ? (
              <>
                <CheckRow label="Sanctions list" text="no answer" />
                <CheckRow label="Company registry" text="no answer" />
              </>
            ) : checking ? (
              <>
                <CheckRow label="Sanctions list" text="checking" />
                <CheckRow label="Company registry" text="checking" />
              </>
            ) : (
              <>
                <CheckRow label="Sanctions list" text="not checked" />
                <CheckRow label="Company registry" text="not checked" />
              </>
            )}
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
              <em>{result ? signatureOf(artifact) : ''}</em>
              <div className={styles.label}>Released by</div>
            </div>
          </div>

          {result ? <Stamp artifact={artifact} /> : null}
        </div>
      </div>

      <div className={`${styles.stub} ${torn ? styles.torn : ''}`}>
        <div className={styles.label}>Release stub</div>
        <div className={styles.figure}>{wholeMoney(supplier.paymentUsd)}</div>
        {result ? (
          <RecordSeal
            hash={artifact.evidenceHash}
            className={styles.seal}
            title="Record seal drawn from this slip's hash"
          />
        ) : (
          <svg className={styles.seal} viewBox="-60 -60 120 120" aria-hidden>
            <circle className={styles.emptySeal} r="54" />
          </svg>
        )}
        <div className={`${styles.status} ${torn ? styles.statusCleared : ''}`}>
          {result ? stubStatusOf(artifact) : failed ? 'Not released' : checking ? 'Checking' : 'Unchecked'}
        </div>
        <p className={styles.note}>
          {result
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

export function SlipBack({
  artifact,
  copied,
  onCopyHash,
  onCopyJson,
  onDownload,
}: {
  artifact: RunnerArtifact;
  copied: 'hash' | 'json' | null;
  onCopyHash: () => void;
  onCopyJson: () => void;
  onDownload: () => void;
}) {
  const hash = artifact.evidenceHash;
  const attestation = attestationLine(artifact);
  const reasons = reasonsOf(artifact);
  const priced = isFullyPriced(artifact);
  const modelCost = priced ? money(artifact.costAccounting.modelCostUsd) : 'Incomplete';
  const totalLabel = priced ? 'Measured total' : 'Known subtotal';

  return (
    <div className={`${styles.face} ${styles.back}`}>
      <div className={styles.backTitle}>
        <span>How we decided</span>
        <span className={styles.label}>Back of slip · {serialOf(artifact).replace('No. ', 'No. ')}</span>
      </div>

      <ol className={styles.backList}>
        {backRows(artifact).map((row, i) => (
          <li key={i}>
            <b>{String(i + 1).padStart(2, '0')}</b>
            <span>{row.text}</span>
            <span>{row.right}</span>
          </li>
        ))}
      </ol>

      {reasons.length > 0 ? (
        <div className={styles.chips} aria-label="Recorded reasons">
          {reasons.map((reason) => (
            <span key={reason} className={styles.chip}>
              {humanReason(reason)}
            </span>
          ))}
        </div>
      ) : null}

      <div className={styles.costGrid}>
        <div className={styles.costCell}>
          <div className={styles.costLabel}>Evidence spend</div>
          <div className={styles.costValue}>{money(artifact.costAccounting.specialistSpendUsd)}</div>
        </div>
        <div className={styles.costCell}>
          <div className={styles.costLabel}>Model meter</div>
          <div className={styles.costValue}>{modelCost}</div>
        </div>
        <div className={styles.costCell}>
          <div className={styles.costLabel}>{totalLabel}</div>
          <div className={styles.costValue}>{money(artifact.costAccounting.totalMeasuredUsd)}</div>
        </div>
        {!priced ? (
          <p className={styles.partial}>
            Some model costs are unknown. The subtotal includes only recorded charges.
          </p>
        ) : null}
      </div>

      <div className={styles.proof}>
        <RecordSeal hash={hash} className={styles.seal} title="Record seal" />
        <div>
          <div className={styles.label}>This seal is drawn from the record’s hash</div>
          <div className={styles.hash}>{hash}</div>
          {attestation ? <p className={styles.note}>{attestation}</p> : null}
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
        {artifact.boundaries.map((boundary, i) => (
          <li key={i}>{boundary}</li>
        ))}
        {artifact.attestation ? <li>Signer trust level: {artifact.attestation.trustLevel}</li> : null}
      </ul>

      <details className={styles.details}>
        <summary>Compare rationales</summary>
        <div className={styles.detailsBody}>
          <p>
            <strong>Model alone:</strong>{' '}
            {artifact.comparison.modelAlone.rationale ??
              artifact.comparison.modelAlone.error ??
              'No usable answer recorded.'}
          </p>
          <p style={{ marginTop: 8 }}>
            <strong>With evidence:</strong>{' '}
            {artifact.comparison.governed.rationale ??
              artifact.comparison.governed.error ??
              'No rationale recorded.'}
          </p>
        </div>
      </details>
      <details className={styles.details}>
        <summary>Inspect artifact JSON</summary>
        <div className={styles.detailsBody}>
          <JsonTreeViewer data={artifact} />
        </div>
      </details>
    </div>
  );
}
