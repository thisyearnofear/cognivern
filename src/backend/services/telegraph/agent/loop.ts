/**
 * The supplier agent loop. The planner picks one legal action per turn; the
 * loop validates it, executes it, and leaves the verdict to the release policy.
 */
import type { Supplier } from '../supplierAssuranceRunner.js';
import { answered, decide, hasSanctionsHit, requirementsOf, summarize } from './requirements.js';
import type {
  AgentAction,
  AgentConfig,
  AgentEvent,
  AgentOutcome,
  AgentState,
  AllowedActions,
  CheckExecutor,
  CheckKind,
  CheckRecord,
  Planner,
  Reason,
  RequirementId,
} from './types.js';

export const DEFAULT_AGENT_CONFIG: AgentConfig = {
  spendCapUsd: 0.05,
  perCallMaxUsd: 0.02,
  maxTurns: 8,
  maxChecksPerKind: 2,
  maxElapsedMs: 90_000,
  screenProviders: ['5298', '4860'],
};

const SEARCH_NAME = /^[\p{L}\p{N} .,&'()\-/]{2,120}$/u;
const MAX_WHY = 160;
const MAX_TEXT = 300;
const MAX_REPLY = 200;

export function newAgentState(caseId: string, supplier: Supplier): AgentState {
  return {
    caseId,
    supplier,
    checks: [],
    spentUsd: 0,
    committedUsd: 0,
    question: null,
    reply: null,
    replyEmpty: false,
    draft: null,
    turns: 0,
    invalidActions: 0,
    mode: 'agent',
  };
}

export function withReply(state: AgentState, reply: string, replyEmpty = false): AgentState {
  return { ...state, reply: reply.replace(/\s+/g, ' ').trim().slice(0, MAX_REPLY), replyEmpty };
}

export function allowedActions(state: AgentState, config: AgentConfig): AllowedActions {
  const requirements = requirementsOf(state.checks);
  const cleared = decide(state.checks).decision === 'proceed';
  const hit = hasSanctionsHit(state.checks);
  const used = new Set(state.checks.map((check) => check.screenProvider));
  const screenProviders = config.screenProviders.filter((provider) => !used.has(provider));
  // A possible match cannot be bought away, so further evidence would be wasted spend.
  const canBuy =
    !hit &&
    requirements.sanctions_clear !== 'failed' &&
    screenProviders.length > 0 &&
    state.committedUsd + config.perCallMaxUsd <= config.spendCapUsd + 1e-9;

  const mayCheck = (kind: CheckKind) => {
    const previous = state.checks.filter((check) => check.kind === kind);
    const last = previous.at(-1);
    if (!canBuy || previous.length >= config.maxChecksPerKind) return false;
    // A vendor answer cannot establish identity, so keep enough budget to settle that too.
    const reserve = kind === 'vendor' && requirements.legal_identity !== 'met' ? 2 : 1;
    if (state.committedUsd + reserve * config.perCallMaxUsd > config.spendCapUsd + 1e-9) return false;
    if (!last) return true;
    // A vendor check is also how the second sanctions screen is bought.
    if (kind === 'vendor' && requirements.sanctions_clear === 'open') return true;
    if (requirements[kind === 'registry' ? 'legal_identity' : 'vendor_verified'] === 'met') {
      return false;
    }
    // Retry only when the specialist never answered, or a person supplied new information.
    return (
      !answered(last.step) || (kind === 'registry' && state.reply !== null && !state.replyEmpty)
    );
  };

  const tools: AllowedActions['tools'] = [];
  if (mayCheck('registry')) tools.push('check_registry');
  if (mayCheck('vendor')) tools.push('verify_vendor');
  // Names the registry has already answered for; asking again buys the same answer.
  const searchedNames = state.checks
    .filter((check) => check.kind === 'registry' && answered(check.step))
    .map((check) => check.searchName.toLowerCase());
  const offer = (names: AllowedActions['tools']) => ({
    tools: names,
    screenProviders,
    searchedNames,
  });

  if (state.checks.length === 0) return offer(tools);
  if (cleared) return offer([...tools, 'finish']);

  // Ask only when evidence has come up short, and draft only once buying is not the next step.
  const stuck =
    requirements.legal_identity === 'failed' || requirements.sanctions_clear === 'failed';
  const exhausted = tools.length === 0;
  const askable = !hit && !state.question;
  // Only a person can supply what the registry lacks, so ask while an answer can still be used.
  const mustAsk =
    askable &&
    requirements.legal_identity === 'failed' &&
    requirements.sanctions_clear !== 'failed' &&
    screenProviders.length > 0 &&
    state.checks.filter((check) => check.kind === 'registry').length < config.maxChecksPerKind &&
    state.committedUsd + config.perCallMaxUsd <= config.spendCapUsd + 1e-9;
  if (mustAsk) return offer([...tools, 'ask_person']);
  if (askable && (stuck || exhausted)) tools.push('ask_person');
  if (!state.draft && (stuck || exhausted || hit)) tools.push('draft_request');
  // A payment that is not cleared cannot be closed without leaving the next person something to do.
  if (state.draft) tools.push('finish');
  return offer(tools);
}

const BRACKETED_IDS = /\s*\((?:checks?\s+)?c\d+(?:\s*(?:,|and|&)\s*c\d+)*\)/gi;

/** Check ids are for citations; on screen they would read as noise. */
function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(BRACKETED_IDS, '')
    .replace(/\b(?:checks?\s+)?c(\d+)\b/gi, 'check $1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Returns a sanitized action, or null when the planner asked for something it may not do. */
export function validateAction(
  action: AgentAction | null,
  allowed: AllowedActions,
): AgentAction | null {
  if (!action || !allowed.tools.includes(action.tool)) return null;
  const why = cleanText(action.why, MAX_WHY);
  if (action.tool === 'check_registry' || action.tool === 'verify_vendor') {
    if (!allowed.screenProviders.includes(action.screenProvider)) return null;
    if (action.tool === 'verify_vendor') return { ...action, why };
    const searchName = cleanText(action.searchName, 120);
    if (allowed.searchedNames.includes(searchName.toLowerCase())) return null;
    return SEARCH_NAME.test(searchName) ? { ...action, why, searchName } : null;
  }
  if (action.tool === 'ask_person') {
    const question = cleanText(action.question, MAX_TEXT);
    return question ? { ...action, why, question } : null;
  }
  if (action.tool === 'draft_request') {
    const message = cleanText(action.message, MAX_TEXT * 2);
    return message ? { ...action, why, message } : null;
  }
  return { ...action, why };
}

/** Keeps only reasons that cite evidence this run actually produced. */
export function citedReasons(state: AgentState, reasons: unknown): Reason[] {
  const known = new Set(state.checks.map((check) => check.id));
  if (state.reply !== null) known.add('reply');
  return (Array.isArray(reasons) ? reasons : []).flatMap((reason: Partial<Reason>) => {
    const text = cleanText(reason?.text, MAX_TEXT);
    const cites = Array.isArray(reason?.cites) ? reason.cites : [];
    return text && cites.length > 0 && cites.every((id) => known.has(id)) ? [{ text, cites }] : [];
  });
}

const POLICY_CLOSE = {
  compliance_gate: 'A sanctions match stops this payment.',
  requirements_met: 'The release policy clears this payment: identity and two sanctions screens are clear.',
  requirements_open: 'The release policy holds this payment until what is missing is supplied.',
  agent_caution: 'A person’s answer raised a concern, so this payment is held.',
} as const;

/** The model sees only what the policy sees, except a person's reply. Only that can add caution. */
function verdictFor(state: AgentState, action: AgentAction | null) {
  const reasons = action?.tool === 'finish' ? citedReasons(state, action.reasons) : [];
  const informed = reasons.some((reason) => reason.cites.includes('reply'));
  const result = decide(
    state.checks,
    action?.tool === 'finish' && informed ? action.recommendation : undefined,
  );
  return { result, reasons };
}

/** Opening words that announce a verdict. */
const VERDICT_WORD = {
  proceed: /^(proceed|clear)/i,
  hold: /^(hold|held)/i,
  reject: /^(reject|stop)/i,
} as const;

function announcesOtherVerdict(text: string, decision: keyof typeof VERDICT_WORD): boolean {
  return Object.entries(VERDICT_WORD).some(
    ([other, pattern]) => other !== decision && pattern.test(text),
  );
}

/** Replaces closing text that argues for another verdict, so the screen never contradicts itself. */
function alignWithPolicy(state: AgentState, action: AgentAction): AgentAction {
  if (action.tool !== 'finish') return action;
  const { result } = verdictFor(state, action);
  const agrees =
    action.recommendation === result.decision &&
    !announcesOtherVerdict(action.why, result.decision);
  if (agrees) return action;
  return { ...action, why: POLICY_CLOSE[result.decidedBy], recommendation: result.decision, reasons: [] };
}

/** Deterministic planner: the fallback when the model is unavailable or misbehaves. */
export const rulePlanner: Planner = {
  async next(state, _config, allowed) {
    const why = 'Following the fixed release checklist.';
    const screenProvider = allowed.screenProviders[0];
    const searched = allowed.searchedNames.includes(state.supplier.name.toLowerCase());
    if (allowed.tools.includes('check_registry') && !searched) {
      return { tool: 'check_registry', why, searchName: state.supplier.name, screenProvider };
    }
    const identity = requirementsOf(state.checks).legal_identity;
    if (allowed.tools.includes('verify_vendor') && identity === 'met') {
      return { tool: 'verify_vendor', why, screenProvider };
    }
    if (allowed.tools.includes('ask_person')) {
      const question = `What is the exact registered legal name of ${state.supplier.name}?`;
      return { tool: 'ask_person', why, who: 'procurement', question };
    }
    if (allowed.tools.includes('draft_request')) {
      const message = `Please review the first payment to ${state.supplier.name}. It is not cleared.`;
      return { tool: 'draft_request', why, to: 'procurement', message };
    }
    return { tool: 'finish', why, recommendation: decide(state.checks).decision, reasons: [] };
  },
};

export async function runSupplierAgent(options: {
  state: AgentState;
  planner: Planner;
  executor: CheckExecutor;
  emit?: (event: AgentEvent) => void;
  config?: AgentConfig;
}): Promise<AgentOutcome> {
  const { executor, config = DEFAULT_AGENT_CONFIG } = options;
  const emit = options.emit ?? (() => {});
  const state: AgentState = { ...options.state, checks: [...options.state.checks] };
  let planner = state.mode === 'rules' ? rulePlanner : options.planner;
  const startedAt = Date.now();

  const finish = (action: AgentAction | null): AgentOutcome => {
    const { result, reasons } = verdictFor(state, action);
    emit({ type: 'run.finished', mode: state.mode, reasons, ...result });
    return { status: 'finished', state, result, reasons };
  };

  if (state.turns === 0) {
    emit({
      type: 'run.started',
      requirements: requirementsOf(state.checks),
      budgetUsd: config.spendCapUsd,
    });
  }

  while (state.turns < config.maxTurns && Date.now() - startedAt < config.maxElapsedMs) {
    const allowed = allowedActions(state, config);
    if (allowed.tools.length === 0) break;
    emit({ type: 'agent.thinking' });
    const proposed = await planner.next(state, config, allowed).catch(() => null);
    const valid = validateAction(proposed, allowed);
    if (!valid) {
      state.invalidActions += 1;
      if (planner === rulePlanner) break;
      if (state.invalidActions >= 2) {
        state.mode = 'rules';
        planner = rulePlanner;
      }
      continue;
    }

    const action = alignWithPolicy(state, valid);
    state.turns += 1;
    const callId = `t${state.turns}`;
    const actionStarted = Date.now();
    emit({ type: 'tool.started', callId, action });
    const done = (check?: CheckRecord) =>
      emit({
        type: 'tool.finished',
        callId,
        tool: action.tool,
        check: check && summarize(check),
        costUsd: check ? (check.step.costUsd ?? null) : null,
        latencyMs: Date.now() - actionStarted,
      });

    if (action.tool === 'finish') {
      done();
      return finish(action);
    }
    if (action.tool === 'ask_person') {
      state.question = { who: action.who, question: action.question };
      done();
      emit({ type: 'run.interrupted', ...state.question });
      return { status: 'waiting', state };
    }
    if (action.tool === 'draft_request') {
      state.draft = { to: action.to, message: action.message };
      done();
      continue;
    }

    const kind: CheckKind = action.tool === 'check_registry' ? 'registry' : 'vendor';
    const searchName = action.tool === 'check_registry' ? action.searchName : state.supplier.name;
    const before = requirementsOf(state.checks);
    const step = await executor.check({
      kind,
      searchName,
      screenProvider: action.screenProvider,
      state,
    });
    const check: CheckRecord = {
      id: `c${state.checks.length + 1}`,
      kind,
      searchName,
      screenProvider: action.screenProvider,
      step,
    };
    state.checks.push(check);
    state.spentUsd += step.costUsd ?? 0;
    state.committedUsd += step.costUsd ?? (step.error ? config.perCallMaxUsd : 0);
    done(check);
    const after = requirementsOf(state.checks);
    for (const id of Object.keys(after) as RequirementId[]) {
      if (after[id] !== before[id]) emit({ type: 'requirement.changed', id, state: after[id] });
    }
    emit({ type: 'budget.changed', spentUsd: state.spentUsd, capUsd: config.spendCapUsd });
  }

  return finish(null);
}
