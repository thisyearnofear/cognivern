'use client';

import { useState } from 'react';
import { ArrowUpRight, FileJson, Loader2 } from 'lucide-react';
import { DecisionStamp } from '@/components/primitives/decision-stamp';
import { JsonTreeViewer, StatusChip } from '@/components/primitives/decision-ops';
import { ASSURANCE_EXHIBITS } from '@/components/assurance/assurance-exhibits';
import { cn } from '@/lib/utils';

const mono = { fontFamily: 'var(--font-jetbrains-mono), monospace' };
const heading = { fontFamily: 'var(--font-space-grotesk), sans-serif' };

function shortHash(value: string): string {
  return `${value.slice(0, 10)}…${value.slice(-8)}`;
}

function ArtifactJsonDisclosure({ href, label }: { href: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadArtifact = () => {
    if (data !== null || loading) return;
    setLoading(true);
    setError(null);
    fetch(href)
      .then((response) => {
        if (!response.ok) throw new Error(`artifact request failed with HTTP ${response.status}`);
        return response.json();
      })
      .then((json) => setData(json))
      .catch((fetchError: unknown) => {
        setError(fetchError instanceof Error ? fetchError.message : String(fetchError));
      })
      .finally(() => setLoading(false));
  };

  return (
    <details
      className="rounded-xl border border-border bg-background/70 px-3 py-2.5"
      onToggle={(event) => {
        const isOpen = event.currentTarget.open;
        setOpen(isOpen);
        if (isOpen) loadArtifact();
      }}
    >
      <summary className="cursor-pointer text-xs font-medium text-primary">
        Inspect artifact JSON
      </summary>
      {open && (
        <div className="mt-3">
          {loading && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              Loading public artifact…
            </div>
          )}
          {error && <p className="text-xs text-red-700 dark:text-red-300">{error}</p>}
          {data !== null && <JsonTreeViewer data={data} label={label} expand={1} />}
        </div>
      )}
    </details>
  );
}

/** Compact inspectable case library. The index carries the decision state;
 * hashes, boundaries and raw JSON stay in the selected artifact panel. */
export function EvidenceCaseExplorer() {
  const [selectedId, setSelectedId] = useState('control');
  const selected = ASSURANCE_EXHIBITS.find((item) => item.id === selectedId) ?? ASSURANCE_EXHIBITS[0];

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[0.9fr_1.1fr]">
      <div className="grid min-w-0 gap-2" role="group" aria-label="Evidence exhibits">
        {ASSURANCE_EXHIBITS.map((item) => {
          const active = item.id === selected.id;
          return (
            <button
              key={item.id}
              id={`evidence-case-${item.id}`}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedId(item.id)}
              className={cn(
                'min-w-0 rounded-2xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'border-primary/35 bg-primary/[0.06]'
                  : 'border-border bg-card hover:bg-muted/35',
              )}
            >
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">{item.title}</span>
                  <span className="mt-1 block line-clamp-2 text-xs leading-relaxed text-muted-foreground">{item.summary}</span>
                </span>
                <StatusChip status={item.status}>{item.statusLabel}</StatusChip>
              </span>
              <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-muted-foreground" style={mono}>
                <span>{item.cost}</span>
                <span>{shortHash(item.sha)}</span>
              </span>
            </button>
          );
        })}
      </div>

      <aside
        aria-live="polite"
        aria-label={`${selected.name} artifact details`}
        className="app-surface-card min-w-0 p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {selected.stamp && <DecisionStamp decision={selected.stamp} label={selected.stamp === "approved" ? "ELIGIBLE" : undefined} />}
              <StatusChip status={selected.status}>{selected.statusLabel}</StatusChip>
            </div>
            <h3 className="mt-3 text-xl font-semibold tracking-tight text-foreground" style={heading}>
              {selected.title}
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{selected.summary}</p>
          </div>
          <a
            href={selected.artifact}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted/60"
          >
            <FileJson className="h-3.5 w-3.5" aria-hidden />
            Open raw JSON
            <ArrowUpRight className="h-3 w-3" aria-hidden />
          </a>
        </div>

        <dl className="mt-5 grid gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-background/70 px-3 py-2.5">
            <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Decision state</dt>
            <dd className="mt-1 break-words font-mono text-xs font-semibold text-foreground" style={mono}>
              {selected.decisionState}
            </dd>
          </div>
          <div className="rounded-xl border border-border bg-background/70 px-3 py-2.5">
            <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Cost</dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-foreground" style={mono}>
              {selected.cost}
            </dd>
          </div>
          <div className="rounded-xl border border-border bg-background/70 px-3 py-2.5 sm:col-span-2">
            <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">SHA-256</dt>
            <dd className="mt-1 break-all font-mono text-xs text-muted-foreground" style={mono} title={selected.sha}>
              {selected.sha}
            </dd>
          </div>
        </dl>

        <div className="mt-3 rounded-xl border border-primary/25 bg-primary/[0.05] px-3 py-2.5">
          <div className="text-[10px] font-medium uppercase tracking-wide text-primary">Next action</div>
          <p className="mt-1 text-xs leading-relaxed text-foreground">{selected.nextAction}</p>
        </div>

        <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.05] px-3 py-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
          {selected.boundary}
        </div>

        <div className="mt-3">
          <ArtifactJsonDisclosure key={selected.artifact} href={selected.artifact} label={selected.name} />
        </div>
      </aside>
    </div>
  );
}
