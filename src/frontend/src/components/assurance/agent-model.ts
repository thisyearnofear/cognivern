/**
 * Pure mapping from supplier-agent stream events to release-slip view state.
 * Every string the screen shows derives from real events or the signed
 * record — nothing here invents an outcome.
 */

export type Decision = 'proceed' | 'hold' | 'reject';
export type RequirementId = 'sanctions_clear' | 'legal_identity' | 'vendor_verified';
export type RequirementState = 'open' | 'met' | 'failed';
export type Requirements = Record<RequirementId, RequirementState>;
export type Person = 'procurement' | 'compliance';
export type ScreenOutcome = 'clear' | 'hit' | 'review' | 'unaccepted';

export interface CheckSummary {
  id: string;
  kind: 'registry' | 'vendor';
  searchName: string;
  screenProvider: string;
  screen: ScreenOutcome;
  answered: boolean;
  accepted: boolean;
  problem?: boolean;
  signals: string[];
  costUsd: number | null;
}

export type AgentAction =
  | { tool: 'check_registry'; why: string; searchName: string; screenProvider: string }
  | { tool: 'verify_vendor'; why: string; screenProvider: string }
  | { tool: 'ask_person'; why: string; who: Person; question: string }
  | { tool: 'draft_request'; why: string; to: Person; message: string }
  | { tool: 'finish'; why: string; recommendation: Decision; reasons: Reason[] };

export interface Reason {
  text: string;
  cites: string[];
}

export type StreamEvent =
  | { type: 'run.started'; requirements: Requirements; budgetUsd: number }
  | { type: 'baseline'; decision: string }
  | { type: 'agent.thinking' }
  | { type: 'tool.started'; callId: string; action: AgentAction }
  | {
      type: 'tool.finished';
      callId: string;
      tool: AgentAction['tool'];
      check?: CheckSummary;
      costUsd: number | null;
      latencyMs: number;
    }
  | { type: 'requirement.changed'; id: RequirementId; state: RequirementState }
  | { type: 'budget.changed'; spentUsd: number; capUsd: number }
  | { type: 'run.interrupted'; who: Person; question: string }
  | {
      type: 'run.finished';
      mode: 'agent' | 'rules';
      reasons: Reason[];
      decision: Decision;
      decidedBy: 'compliance_gate' | 'requirements_met' | 'requirements_open' | 'agent_caution';
      missing: RequirementId[];
    }
  | { type: 'run.record'; record: AgentRecord }
  | { type: 'run.failed'; error: string };

export type WireEvent = StreamEvent & { runId: string; seq: number; at: number };

export interface AgentRecordCheck extends CheckSummary {
  step?: { error?: string; costUsd?: number | null };
}

export interface AgentRecord {
  artifactType: string;
  schema?: string;
  generatedAt: string;
  durationMs: number;
  case: {
    id: string;
    supplier: {
      name: string;
      type: 'entity' | 'individual';
      country: string;
      paymentUsd: number;
      paymentRail: string;
    };
  };
  agent: { mode: 'agent' | 'rules'; model: string | null; turns: number };
  checks: AgentRecordCheck[];
  requirements: Requirements;
  question: { who: Person; question: string } | null;
  personReply: string | null;
  draft: { to: Person; message: string } | null;
  result: {
    decision: Decision;
    decidedBy: string;
    missing: RequirementId[];
    reasons: Reason[];
  };
  modelAlone: { decision: string };
  costAccounting: {
    specialistSpendUsd: number;
    modelCostUsd: number;
    totalMeasuredUsd: number;
    coverage: 'all_priced' | 'incomplete';
  };
  boundaries: string[];
  evidenceHash: string;
  attestation?: {
    signed: boolean;
    trustLevel: string;
    signer: string | null;
    hash: string;
  };
}

export interface ToolItem {
  callId: string;
  tool: AgentAction['tool'];
  action: AgentAction;
  running: boolean;
  check?: CheckSummary;
  costUsd: number | null;
  latencyMs?: number;
}

export interface AgentView {
  requirements: Requirements;
  budget: { spentUsd: number; capUsd: number };
  baseline: string | null;
  thinking: boolean;
  tools: ToolItem[];
  interrupted: { who: Person; question: string } | null;
  sentAnswer: string | null;
  draft: { to: Person; message: string } | null;
  finished: {
    decision: Decision;
    decidedBy: string;
    missing: RequirementId[];
    mode: 'agent' | 'rules';
    reasons: Reason[];
  } | null;
  record: AgentRecord | null;
  failed: string | null;
}

export function emptyAgentView(): AgentView {
  return {
    requirements: { sanctions_clear: 'open', legal_identity: 'open', vendor_verified: 'open' },
    budget: { spentUsd: 0, capUsd: 0.05 },
    baseline: null,
    thinking: false,
    tools: [],
    interrupted: null,
    sentAnswer: null,
    draft: null,
    finished: null,
    record: null,
    failed: null,
  };
}

export function applyEvent(view: AgentView, event: StreamEvent): AgentView {
  switch (event.type) {
    case 'run.started':
      return {
        ...view,
        requirements: event.requirements,
        budget: { ...view.budget, capUsd: event.budgetUsd },
      };
    case 'baseline':
      return { ...view, baseline: event.decision };
    case 'agent.thinking':
      return { ...view, thinking: true };
    case 'tool.started': {
      const item: ToolItem = {
        callId: event.callId,
        tool: event.action.tool,
        action: event.action,
        running: true,
        costUsd: null,
      };
      const tools = view.tools.some((t) => t.callId === event.callId)
        ? view.tools.map((t) => (t.callId === event.callId ? item : t))
        : [...view.tools, item];
      const next = { ...view, thinking: false, tools };
      if (event.action.tool === 'draft_request') {
        next.draft = { to: event.action.to, message: event.action.message };
      }
      return next;
    }
    case 'tool.finished':
      return {
        ...view,
        tools: view.tools.map((t) =>
          t.callId === event.callId
            ? { ...t, running: false, check: event.check, costUsd: event.costUsd, latencyMs: event.latencyMs }
            : t,
        ),
      };
    case 'requirement.changed':
      return { ...view, requirements: { ...view.requirements, [event.id]: event.state } };
    case 'budget.changed':
      return { ...view, budget: { spentUsd: event.spentUsd, capUsd: event.capUsd } };
    case 'run.interrupted':
      return { ...view, thinking: false, interrupted: { who: event.who, question: event.question } };
    case 'run.finished':
      return {
        ...view,
        thinking: false,
        interrupted: null,
        finished: {
          decision: event.decision,
          decidedBy: event.decidedBy,
          missing: event.missing,
          mode: event.mode,
          reasons: event.reasons,
        },
      };
    case 'run.record':
      return { ...view, record: event.record };
    case 'run.failed':
      return { ...view, thinking: false, failed: event.error };
    default:
      return view;
  }
}

/* ---- slip derivations --------------------------------------------------- */

export type SlipTone = 'good' | 'bad' | 'neutral';

export interface SlipRow {
  key: string;
  label: string;
  text: string;
  tone: SlipTone;
}

function finishedChecks(view: AgentView): CheckSummary[] {
  return view.tools.flatMap((t) => (t.check ? [t.check] : []));
}

export function sanctionsRow(view: AgentView): { text: string; tone: SlipTone } {
  const checks = finishedChecks(view);
  if (checks.some((c) => c.screen === 'hit')) return { text: 'MATCH', tone: 'bad' };
  if (checks.some((c) => c.screen === 'review')) return { text: 'possible match', tone: 'bad' };
  if (view.requirements.sanctions_clear === 'met') return { text: 'clear (2 screens)', tone: 'good' };
  const clearProviders = new Set(
    checks.filter((c) => c.screen === 'clear').map((c) => c.screenProvider),
  );
  if (clearProviders.size === 1) return { text: '1 of 2 clear', tone: 'neutral' };
  if (checks.length > 0 && checks.every((c) => c.screen === 'unaccepted')) {
    return { text: 'not accepted', tone: 'neutral' };
  }
  return { text: 'not checked', tone: 'neutral' };
}

export function identityRow(view: AgentView): { text: string; tone: SlipTone } {
  if (view.requirements.legal_identity === 'met') {
    return { text: 'registered and active', tone: 'good' };
  }
  if (view.requirements.legal_identity === 'failed') {
    return { text: 'NOT CONFIRMED', tone: 'bad' };
  }
  const unanswered = finishedChecks(view).find((c) => c.kind === 'registry' && !c.answered);
  if (unanswered) {
    return { text: unanswered.screen !== 'clear' ? 'not bought' : 'no answer', tone: 'neutral' };
  }
  return { text: 'not checked', tone: 'neutral' };
}

export function vendorRow(view: AgentView): { text: string; tone: SlipTone } {
  if (view.requirements.vendor_verified === 'met') return { text: 'verified', tone: 'good' };
  if (view.requirements.vendor_verified === 'failed') {
    return { text: 'PROBLEM REPORTED', tone: 'bad' };
  }
  const vendor = finishedChecks(view).filter((c) => c.kind === 'vendor');
  if (vendor.some((c) => c.answered)) return { text: 'no problem reported', tone: 'neutral' };
  const unanswered = vendor.at(0);
  if (unanswered) {
    return { text: unanswered.screen !== 'clear' ? 'not bought' : 'no answer', tone: 'neutral' };
  }
  return { text: 'not checked', tone: 'neutral' };
}

export function slipRows(view: AgentView): SlipRow[] {
  const sanctions = sanctionsRow(view);
  const identity = identityRow(view);
  const vendor = vendorRow(view);
  return [
    { key: 'sanctions_clear', label: 'Sanctions screening', ...sanctions },
    { key: 'legal_identity', label: 'Legal identity', ...identity },
    { key: 'vendor_verified', label: 'Vendor check', ...vendor },
  ];
}

export type RunPhase =
  | 'before'
  | 'code'
  | 'running'
  | 'interrupted'
  | 'finished'
  | 'failed';

export function signatureLine(phase: RunPhase, view: AgentView): string {
  if (phase === 'interrupted') return 'waiting for your answer';
  if (phase === 'running') return 'the agent is working';
  if (phase === 'finished' && view.finished) {
    if (view.finished.decision === 'reject') return 'release refused';
    if (view.finished.decision === 'proceed') return 'cleared, not sent';
    return 'waiting for a person';
  }
  return '';
}

export function stubStatus(phase: RunPhase, view: AgentView): string {
  if (phase === 'finished' && view.finished) {
    return view.finished.decision === 'proceed' ? 'Cleared · not sent' : 'Not released';
  }
  if (phase === 'running' || phase === 'interrupted') return 'Checking';
  if (phase === 'failed') return 'Not released';
  return 'Unchecked';
}

export function stampOf(decision: Decision): {
  word: 'HELD' | 'STOPPED' | 'CLEARED';
  line: string;
  tone: 'held' | 'stopped' | 'cleared';
} {
  if (decision === 'reject') {
    return { word: 'STOPPED', line: 'COGNIVERN · NOT RELEASED', tone: 'stopped' };
  }
  if (decision === 'proceed') {
    return { word: 'CLEARED', line: 'COGNIVERN · NOT PAID', tone: 'cleared' };
  }
  return { word: 'HELD', line: 'COGNIVERN · NOT RELEASED', tone: 'held' };
}

export function modelAloneLine(view: AgentView): { struck: string | null; text: string } | null {
  const alone = view.baseline ?? view.record?.modelAlone.decision ?? null;
  const decision = view.finished?.decision;
  if (!alone || !decision) return null;
  if (alone === 'unparseable' || alone === 'error') {
    return { struck: null, text: 'The AI on its own gave no usable answer' };
  }
  if (alone !== decision) {
    return { struck: alone, text: 'The AI on its own said' };
  }
  return { struck: null, text: `The AI on its own also said “${alone}”` };
}

export function serialOf(record: AgentRecord | null): string {
  return record ? `No. ${record.evidenceHash.slice(0, 8)}` : 'No. ————————';
}

/** [accent, rest] — accent renders in the decision colour on the result. */
export function headlineOf(phase: RunPhase, view: AgentView, elapsed: number): [string, string] {
  if (phase === 'interrupted') return ['The agent has a question for you.', ''];
  if (phase === 'running') return ['The agent is checking…', ` ${elapsed}s`];
  if (phase === 'failed') return ['The run didn’t finish.', ''];
  if (phase !== 'finished' || !view.finished) return ['', ''];
  const { decision, decidedBy, missing } = view.finished;
  const checks = finishedChecks(view);
  const record = view.record;
  const legalFailed = view.requirements.legal_identity === 'failed';
  const checkFailed = record?.checks.some((c) => c.step?.error) || false;
  if (decision === 'reject' && checks.some((c) => c.screen === 'hit')) {
    return ['Stopped.', ' This supplier is on a sanctions list.'];
  }
  if (decision === 'reject') return ['Stopped.', ' Don’t release this payment.'];
  if (decision === 'hold' && decidedBy === 'agent_caution') {
    return ['Held.', ' The agent raised a concern.'];
  }
  if (decision === 'hold' && checks.some((c) => c.screen === 'review')) {
    return ['Held.', ' A possible sanctions match needs a person.'];
  }
  if (decision === 'hold' && legalFailed) {
    return ['Held.', ' We couldn’t confirm who you’re paying.'];
  }
  if (decision === 'hold' && checkFailed) {
    return ['Held.', ' A check didn’t complete.'];
  }
  if (decision === 'hold' && missing.includes('sanctions_clear')) {
    return ['Held.', ' We don’t have two sanctions screens.'];
  }
  if (decision === 'hold') return ['Held.', ' A person needs to look at this.'];
  return ['Cleared to release.', ' Nothing was paid.'];
}

export function nextActionLine(view: AgentView): string | null {
  if (!view.finished) return null;
  const { decision, missing } = view.finished;
  const checks = finishedChecks(view);
  const checkFailed = view.record?.checks.some((check) => check.step?.error) ?? false;

  if (decision === 'proceed') {
    return 'A named operator may authorize release in the payment system. This artifact is eligibility evidence; it does not move money.';
  }
  if (checks.some((check) => check.screen === 'hit')) {
    return 'Do not release or reuse these payment details. Preserve this artifact and escalate the sanctions match to compliance.';
  }
  if (checks.some((check) => check.screen === 'review')) {
    return 'Ask compliance to confirm or dismiss the possible match with independent identifiers such as date of birth, nationality or registration number; keep the payment held meanwhile.';
  }
  if (view.requirements.legal_identity === 'failed' || missing.includes('legal_identity')) {
    return 'Collect authoritative registry or onboarding evidence for the legal identity before any release.';
  }
  if (checkFailed) {
    return 'Rerun the failed check or buy independent evidence. An unavailable check is not a clear result.';
  }
  if (missing.includes('sanctions_clear')) {
    return 'Obtain a second independent sanctions screen before release.';
  }
  if (decision === 'reject') {
    return 'Do not release this payment. Preserve the artifact and route the supplier back through compliance review.';
  }
  return 'Route this artifact to the accountable approver. The payment stays held until the missing requirement is resolved.';
}

export function evidenceFreshnessLine(record: AgentRecord): string {
  const generated = record.generatedAt
    ? record.generatedAt.replace('T', ' ').replace(/\.\d+Z$/, 'Z').replace(/Z$/, ' UTC')
    : 'at an unrecorded time';
  return `Generated ${generated}. Evidence is point-in-time; recheck if the supplier, approval, chain state or sanctions data changes.`;
}

/* ---- timeline derivations ------------------------------------------------ */

const SCREEN_NAMES: Record<string, string> = {
  '5298': 'Counterproof screener',
  '6785': 'Praman Sanctions Desk',
  '7061': 'Plumbline Sanctions',
  '4860': 'Sanctions Name Evidence',
  '5433': 'OFAC SDN Entity Screen',
};

export function screenerName(provider: string): string {
  return SCREEN_NAMES[provider] ?? `Screener ${provider}`;
}

export function specialistName(kind: 'registry' | 'vendor'): string {
  return kind === 'registry' ? 'DataWire registry' : 'Vendor registration check';
}

export function checkChips(check: CheckSummary): { text: string; tone: SlipTone }[] {
  const chips: { text: string; tone: SlipTone }[] = [];
  if (check.screen === 'clear') chips.push({ text: 'sanctions screen clear', tone: 'good' });
  if (check.screen === 'unaccepted') chips.push({ text: 'screen not accepted', tone: 'bad' });
  if (check.screen === 'review') chips.push({ text: 'possible match', tone: 'bad' });
  if (check.screen === 'hit') chips.push({ text: 'SANCTIONS MATCH', tone: 'bad' });
  if (check.accepted) {
    chips.push({
      text: check.kind === 'registry' ? 'registered and active' : 'vendor verified',
      tone: 'good',
    });
  } else if (check.answered && check.kind === 'vendor' && !check.problem) {
    chips.push({ text: 'no problem reported', tone: 'neutral' });
  } else if (check.answered) {
    chips.push({
      text: check.kind === 'registry' ? 'not confirmed' : 'problem reported',
      tone: 'bad',
    });
  } else {
    chips.push({ text: check.screen !== 'clear' ? 'nothing bought' : 'no answer', tone: 'neutral' });
  }
  return chips;
}

export function toolTitle(item: ToolItem): string {
  if (item.tool === 'check_registry') {
    return item.running ? 'Checking the company registry' : 'Checked the company registry';
  }
  if (item.tool === 'verify_vendor') {
    return item.running ? 'Verifying the vendor' : 'Verified the vendor';
  }
  if (item.action.tool === 'ask_person') return `Asking ${item.action.who}`;
  if (item.action.tool === 'draft_request') return `Drafted a message to ${item.action.to}`;
  return 'Finishing';
}

export function citeLabel(cite: string, replayed = false): string {
  if (cite === 'reply') return replayed ? 'their answer' : 'your answer';
  const match = /^c(\d+)$/.exec(cite);
  return match ? `check ${match[1]}` : cite;
}

/* ---- back of slip ---------------------------------------------------------- */

const RULE_TEXT: Record<string, string> = {
  compliance_gate: 'Rule: a sanctions match stops the payment',
  requirements_open: 'Rule: a requirement is not met, so hold for a person',
  requirements_met: 'Registry identity and two sanctions screens are clear',
  agent_caution: 'Rule: your answer raised a concern, so hold',
};

export interface BackRow {
  text: string;
  right: string;
}

const REQUIREMENT_LABELS: Record<RequirementId, string> = {
  sanctions_clear: 'Sanctions screening',
  legal_identity: 'Legal identity',
  vendor_verified: 'Vendor check',
};

export function backRows(view: AgentView): BackRow[] {
  const record = view.record;
  if (!record || !view.finished) return [];
  const rows: BackRow[] = [];
  const rowByKey = new Map(slipRows(view).map((row) => [row.key, row.text]));
  for (const id of ['sanctions_clear', 'legal_identity', 'vendor_verified'] as RequirementId[]) {
    rows.push({
      text: `${REQUIREMENT_LABELS[id]}: ${rowByKey.get(id) ?? record.requirements[id]}`,
      right: id === 'vendor_verified' ? 'optional' : 'required',
    });
  }
  for (const check of record.checks) {
    rows.push({
      text: `${check.kind === 'registry' ? 'Company registry' : 'Vendor check'}: ${
        checkChips(check).map((chip) => chip.text).join(' · ') || 'no answer'
      }`,
      right:
        check.costUsd !== null && check.costUsd !== undefined
          ? `${money(check.costUsd)} test`
          : 'no recorded cost',
    });
  }
  rows.push({
    text: RULE_TEXT[view.finished.decidedBy] ?? `Rule: ${view.finished.decidedBy || 'not recorded'}`,
    right: 'release policy',
  });
  rows.push({
    text:
      view.finished.mode === 'rules'
        ? `The fixed checklist ran ${record.agent.turns} steps.`
        : `The agent chose ${record.agent.turns} steps.`,
    right: 'agent',
  });
  rows.push({
    text: 'No supplier money moved.',
    right: `${ms(record.durationMs)} · $0 moved`,
  });
  return rows;
}

/* ---- shared money/format helpers ------------------------------------------- */

export function money(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'unpriced';
  if (value === 0) return '$0';
  if (value < 0.01) return `$${value.toFixed(6)}`;
  return `$${value.toFixed(4)}`;
}

export function centsMoney(value: number): string {
  return `$${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function wholeMoney(value: number): string {
  return `$${value.toLocaleString('en-US')}`;
}

export function ms(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${Math.round(value / 1000)} s`;
}

export function shortHash(value: string | null | undefined): string {
  if (!value) return '—';
  return `${value.slice(0, 10)}…${value.slice(-8)}`;
}

export function attestationLine(record: AgentRecord): string {
  const att = record.attestation;
  if (!att) return '';
  const base = !att.signed
    ? 'Unsigned record. The hash alone does not identify the signer.'
    : att.trustLevel === 'signed_cre_artifact_untrusted_signer'
      ? 'Signed record. Signer trust has not been established.'
      : `Attestation: ${att.trustLevel}`;
  return att.signed && att.signer ? `${base} · signer ${shortHash(att.signer)}` : base;
}
