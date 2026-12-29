'use client';

import { useId, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock3,
  FileJson,
  Loader2,
  SkipForward,
  Wrench,
  XCircle,
} from 'lucide-react';
import { MandateReservoir } from '@/components/primitives/mandate-reservoir';
import { cn } from '@/lib/utils';

const mono = { fontFamily: 'var(--font-jetbrains-mono), monospace' };

/** Shared state grammar for decision-oriented surfaces. These statuses describe
 * the state of a decision or execution step, not the visual tone of an isolated badge. */
export type DecisionStepStatus =
  | 'waiting'
  | 'running'
  | 'done'
  | 'held'
  | 'rejected'
  | 'skipped'
  | 'failed';

export interface DecisionRunStep {
  id: string;
  title: string;
  status: DecisionStepStatus;
  detail?: string;
  meta?: string;
  content?: ReactNode;
}

const STATUS_META: Record<
  DecisionStepStatus,
  {
    label: string;
    icon: typeof Circle;
    iconClass: string;
    chipClass: string;
  }
> = {
  waiting: {
    label: 'Waiting',
    icon: Circle,
    iconClass: 'text-muted-foreground/50',
    chipClass: 'border-border bg-muted/40 text-muted-foreground',
  },
  running: {
    label: 'Running',
    icon: Loader2,
    iconClass: 'animate-spin text-primary',
    chipClass: 'border-primary/35 bg-primary/10 text-primary',
  },
  done: {
    label: 'Done',
    icon: CheckCircle2,
    iconClass: 'text-emerald-600 dark:text-emerald-400',
    chipClass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  held: {
    label: 'Held',
    icon: Clock3,
    iconClass: 'text-amber-600 dark:text-amber-400',
    chipClass: 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300',
  },
  rejected: {
    label: 'Rejected',
    icon: XCircle,
    iconClass: 'text-red-600 dark:text-red-400',
    chipClass: 'border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300',
  },
  skipped: {
    label: 'Skipped',
    icon: SkipForward,
    iconClass: 'text-muted-foreground',
    chipClass: 'border-border bg-muted/40 text-muted-foreground',
  },
  failed: {
    label: 'Failed',
    icon: AlertTriangle,
    iconClass: 'text-red-600 dark:text-red-400',
    chipClass: 'border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300',
  },
};

export function statusLabel(status: DecisionStepStatus): string {
  return STATUS_META[status].label;
}

export function StatusChip({
  status,
  children,
  className,
}: {
  status: DecisionStepStatus;
  children?: ReactNode;
  className?: string;
}) {
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium',
        meta.chipClass,
        className,
      )}
    >
      <Icon className={cn('h-3 w-3', status === 'running' && 'animate-spin')} aria-hidden />
      {children ?? meta.label}
    </span>
  );
}

function terminalStepCount(steps: DecisionRunStep[]): number {
  return steps.filter((step) => step.status !== 'waiting' && step.status !== 'running').length;
}

/** Compact operational stepper for agent/execution surfaces. It only marks a
 * step running when the caller has real work in flight; it is never used to
 * fabricate granular backend progress. */
export function AgentRunTimeline({
  heading = 'Decision run',
  steps,
  className,
}: {
  heading?: string;
  steps: DecisionRunStep[];
  className?: string;
}) {
  const terminal = terminalStepCount(steps);
  return (
    <div className={cn('min-w-0', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">{heading}</h3>
        <span aria-live="polite" className="text-xs text-muted-foreground">
          {terminal} of {steps.length} settled
        </span>
      </div>
      <ol className="mt-4 space-y-0">
        {steps.map((step, index) => {
          const meta = STATUS_META[step.status];
          const Icon = meta.icon;
          return (
            <li key={step.id} className="relative pb-4 last:pb-0">
              {index < steps.length - 1 && (
                <span
                  aria-hidden
                  className="absolute bottom-0 left-[13px] top-7 w-px bg-border"
                />
              )}
              <div className="flex gap-3">
                <span
                  className={cn(
                    'z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border bg-card',
                    meta.chipClass,
                  )}
                >
                  <Icon className={cn('h-3.5 w-3.5', meta.iconClass)} aria-hidden />
                  <span className="sr-only">{meta.label}</span>
                </span>
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-foreground">{step.title}</div>
                      {step.detail && (
                        <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                          {step.detail}
                        </div>
                      )}
                    </div>
                    {step.meta && (
                      <div className="font-mono text-[11px] tabular-nums text-muted-foreground" style={mono}>
                        {step.meta}
                      </div>
                    )}
                  </div>
                  {step.content && <div className="mt-3">{step.content}</div>}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Bounded-spend meter backed by the shared MandateReservoir primitive. */
export function DecisionMeter({
  label,
  used,
  capacity,
  formatValue,
  note,
  className,
}: {
  label: string;
  used: number;
  capacity: number;
  formatValue: (value: number) => string;
  note?: string;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <MandateReservoir
        capacity={capacity}
        consumed={used}
        label={label}
        subject={label}
        formatValue={formatValue}
        compact
      />
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        <span>{formatValue(used)} used</span>
        <span>{formatValue(Math.max(0, capacity - used))} remaining</span>
      </div>
      {note && <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{note}</p>}
    </div>
  );
}

function primitiveText(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

/** A single bounded tool/evidence invocation. Inputs and output are visible;
 * run identifiers and hashes stay behind the technical disclosure. */
export function ToolCallCard({
  name,
  status,
  summary,
  input,
  output,
  cost,
  latency,
  reviewFlag = false,
  error,
  technical,
  defaultOpen,
  className,
}: {
  name: string;
  status: DecisionStepStatus;
  summary: string;
  input: Record<string, unknown>;
  output: string;
  cost?: string;
  latency?: string;
  reviewFlag?: boolean;
  error?: string;
  technical?: Array<{ label: string; value: string }>;
  defaultOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen ?? status !== 'done');
  const panelId = useId();
  const entries = Object.entries(input).slice(0, 4);
  return (
    <div className={cn('app-surface-card overflow-hidden', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-primary">
          <Wrench className="h-4 w-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-mono text-sm font-semibold text-foreground" style={mono}>
            {name}
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{summary}</span>
        </span>
        {(cost || latency) && (
          <span className="hidden shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground sm:block" style={mono}>
            {[cost, latency].filter(Boolean).join(' · ')}
          </span>
        )}
        <StatusChip status={status} />
        <ChevronRight className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} aria-hidden />
      </button>
      {open && (
        <div id={panelId} className="border-t border-border px-4 py-3">
          <div className="grid gap-2 sm:grid-cols-2">
            {entries.map(([key, value]) => (
              <div key={key} className="rounded-xl border border-border bg-card px-3 py-2">
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{key}</div>
                <div className="mt-0.5 break-words text-xs font-medium text-foreground">
                  {primitiveText(value)}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 rounded-xl border border-border bg-card px-3 py-2.5">
            <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Output</div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{output}</p>
            {reviewFlag && (
              <p className="mt-2 text-xs font-medium text-amber-800 dark:text-amber-300">
                Step flagged for review
              </p>
            )}
            {error && (
              <p className="mt-2 text-xs font-medium text-red-700 dark:text-red-300">{error}</p>
            )}
          </div>
          {technical && technical.length > 0 && (
            <details className="mt-3 rounded-xl border border-border bg-card px-3 py-2.5">
              <summary className="cursor-pointer text-xs font-medium text-primary">
                Technical references
              </summary>
              <dl className="mt-2 space-y-1.5 font-mono text-[11px] text-muted-foreground" style={mono}>
                {technical.map((item) => (
                  <div key={item.label} className="grid gap-1 sm:grid-cols-[88px_1fr]">
                    <dt>{item.label}</dt>
                    <dd className="break-all">{item.value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

export interface DecisionDeltaRow {
  label: string;
  baseline: string;
  governed: string;
  changed?: boolean;
}

/** Structured decision comparison: unchanged context stays quiet, while the
 * governed difference is the visually loud cell. */
export function DecisionDelta({
  rows,
  className,
}: {
  rows: DecisionDeltaRow[];
  className?: string;
}) {
  return (
    <div className={cn('app-surface-card overflow-hidden', className)}>
      <div className="hidden border-b border-border bg-muted/30 px-3 py-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground sm:grid sm:grid-cols-[0.72fr_1fr_1fr] sm:px-4">
        <span>Decision basis</span>
        <span>Model alone</span>
        <span className="text-primary">Cognivern governed</span>
      </div>
      <div>
        {rows.map((row) => (
          <div
            key={row.label}
            className="grid grid-cols-1 gap-3 border-b border-border px-3 py-3 text-xs last:border-b-0 sm:grid-cols-[0.72fr_1fr_1fr] sm:gap-2 sm:px-4"
          >
            <div className="min-w-0 font-medium text-muted-foreground">{row.label}</div>
            <div className="min-w-0 break-words text-muted-foreground">
              <span className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-muted-foreground/80 sm:hidden">
                Model
              </span>
              <span>{row.baseline}</span>
            </div>
            <div
              className={cn(
                'min-w-0 break-words rounded-lg px-2 py-1 font-medium',
                row.changed
                  ? 'border border-primary/25 bg-primary/[0.06] text-foreground'
                  : 'text-muted-foreground',
              )}
            >
              <span className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-primary/80 sm:hidden">
                Governed
              </span>
              <span>{row.governed}</span>
              {row.changed && (
                <span className="mt-1 block w-fit whitespace-nowrap rounded-full bg-primary/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-primary sm:ml-1.5 sm:mt-0 sm:inline-block">
                  changed
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

type JsonContainer = Record<string, unknown> | unknown[];

function isContainer(value: unknown): value is JsonContainer {
  return typeof value === 'object' && value !== null;
}

function containerEntries(value: JsonContainer): Array<[string, unknown]> {
  return Array.isArray(value) ? value.map((item, index) => [String(index), item] as [string, unknown]) : Object.entries(value);
}

function containerPreview(value: JsonContainer): string {
  const count = containerEntries(value).length;
  return Array.isArray(value) ? `[${count} item${count === 1 ? '' : 's'}]` : `{${count} key${count === 1 ? '' : 's'}}`;
}

function initialExpandedPaths(data: unknown, expand: number): Set<string> {
  const paths = new Set<string>();
  const visit = (value: unknown, path: string, depth: number) => {
    if (!isContainer(value) || depth >= expand) return;
    paths.add(path);
    for (const [key, child] of containerEntries(value)) {
      visit(child, path ? `${path}.${key}` : key, depth + 1);
    }
  };
  visit(data, '', 0);
  return paths;
}

function JsonLeaf({ value }: { value: unknown }) {
  if (typeof value === 'string') {
    return <span className="break-all text-emerald-700 dark:text-emerald-300">&quot;{value}&quot;</span>;
  }
  if (typeof value === 'number') {
    return <span className="text-sky-700 dark:text-sky-300">{String(value)}</span>;
  }
  if (typeof value === 'boolean') {
    return <span className="text-amber-700 dark:text-amber-300">{String(value)}</span>;
  }
  if (value === null) return <span className="text-muted-foreground">null</span>;
  return <span className="break-all text-muted-foreground">{primitiveText(value)}</span>;
}

/** Small accessible JSON tree for progressive artifact inspection. It avoids
 * the wall-of-text effect of raw JSON while keeping the full artifact visible
 * to auditors one level down. */
export function JsonTreeViewer({
  data,
  label = 'artifact',
  expand = 1,
  className,
}: {
  data: unknown;
  label?: string;
  expand?: number;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(() => initialExpandedPaths(data, expand));

  const toggle = (path: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const renderNode = (keyLabel: string, value: unknown, path: string, depth: number): ReactNode => {
    const paddingLeft = depth * 12;
    if (!isContainer(value)) {
      return (
        <div role="treeitem" aria-selected={false} className="py-1" style={{ paddingLeft }} key={path || keyLabel}>
          <span className="text-muted-foreground">{keyLabel}</span>
          <span className="text-muted-foreground">: </span>
          <JsonLeaf value={value} />
        </div>
      );
    }
    const isOpen = expanded.has(path);
    const children = containerEntries(value);
    return (
      <div role="treeitem" aria-expanded={isOpen} aria-selected={false} className="py-0.5" style={{ paddingLeft }} key={path || keyLabel}>
        <button
          type="button"
          onClick={() => toggle(path)}
          className="inline-flex max-w-full items-center gap-1 rounded text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight className={cn('h-3 w-3 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-90')} aria-hidden />
          <span className="text-muted-foreground">{keyLabel}</span>
          {!isOpen && <span className="ml-1 text-muted-foreground/70">{containerPreview(value)}</span>}
        </button>
        {isOpen && (
          <div role="group" className="border-l border-border/70 pl-2">
            {children.map(([childKey, childValue]) =>
              renderNode(childKey, childValue, path ? `${path}.${childKey}` : childKey, depth + 1),
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={cn('app-surface-card', className)}>
      <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground">
        <FileJson className="h-3.5 w-3.5 text-primary" aria-hidden />
        {label}
      </div>
      <div
        role="tree"
        aria-label={label}
        className="max-h-96 overflow-auto px-3 py-2 font-mono text-[11px] leading-relaxed"
        style={mono}
      >
        {renderNode(label, data, '', 0)}
      </div>
    </div>
  );
}
