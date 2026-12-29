import type { Decision, StepEvidence, Supplier } from '../supplierAssuranceRunner.js';

export type CheckKind = 'registry' | 'vendor';
export type RequirementId = 'sanctions_clear' | 'legal_identity' | 'vendor_verified';
export type RequirementState = 'open' | 'met' | 'failed';
export type Requirements = Record<RequirementId, RequirementState>;
export type ScreenOutcome = 'clear' | 'hit' | 'review' | 'unaccepted';
export type Person = 'procurement' | 'compliance';

export interface CheckRecord {
  id: string;
  kind: CheckKind;
  searchName: string;
  screenProvider: string;
  step: StepEvidence;
}

export interface Reason {
  text: string;
  cites: string[];
}

export type AgentAction =
  | { tool: 'check_registry'; why: string; searchName: string; screenProvider: string }
  | { tool: 'verify_vendor'; why: string; screenProvider: string }
  | { tool: 'ask_person'; why: string; who: Person; question: string }
  | { tool: 'draft_request'; why: string; to: Person; message: string }
  | { tool: 'finish'; why: string; recommendation: Decision; reasons: Reason[] };

export type ToolName = AgentAction['tool'];

export interface AgentState {
  caseId: string;
  supplier: Supplier;
  checks: CheckRecord[];
  /** Cost recorded by providers. */
  spentUsd: number;
  /** Spend counted against the cap; an unknown cost counts as the per-call maximum. */
  committedUsd: number;
  question: { who: Person; question: string } | null;
  reply: string | null;
  /** The person said they have nothing new, so searching again would be wasted spend. */
  replyEmpty: boolean;
  draft: { to: Person; message: string } | null;
  turns: number;
  invalidActions: number;
  mode: 'agent' | 'rules';
}

export interface AgentConfig {
  spendCapUsd: number;
  perCallMaxUsd: number;
  maxTurns: number;
  maxChecksPerKind: number;
  maxElapsedMs: number;
  screenProviders: string[];
}

export interface PolicyDecision {
  decision: Decision;
  decidedBy: 'compliance_gate' | 'requirements_met' | 'requirements_open' | 'agent_caution';
  missing: RequirementId[];
}

export type AgentEvent =
  | { type: 'run.started'; requirements: Requirements; budgetUsd: number }
  | { type: 'agent.thinking' }
  | { type: 'tool.started'; callId: string; action: AgentAction }
  | {
      type: 'tool.finished';
      callId: string;
      tool: ToolName;
      check?: CheckSummary;
      costUsd: number | null;
      latencyMs: number;
    }
  | { type: 'requirement.changed'; id: RequirementId; state: RequirementState }
  | { type: 'budget.changed'; spentUsd: number; capUsd: number }
  | { type: 'run.interrupted'; who: Person; question: string }
  | ({ type: 'run.finished'; mode: AgentState['mode']; reasons: Reason[] } & PolicyDecision);

export interface CheckSummary {
  id: string;
  kind: CheckKind;
  searchName: string;
  screenProvider: string;
  screen: ScreenOutcome;
  answered: boolean;
  accepted: boolean;
  /** The specialist stated a finding, as opposed to leaving fields out. */
  problem: boolean;
  signals: string[];
  costUsd: number | null;
}

export interface Planner {
  next(state: AgentState, config: AgentConfig, allowed: AllowedActions): Promise<AgentAction | null>;
}

export interface AllowedActions {
  tools: ToolName[];
  screenProviders: string[];
  searchedNames: string[];
}

export interface CheckExecutor {
  check(request: {
    kind: CheckKind;
    searchName: string;
    screenProvider: string;
    state: AgentState;
  }): Promise<StepEvidence>;
}

export type AgentOutcome =
  | { status: 'waiting'; state: AgentState }
  | { status: 'finished'; state: AgentState; result: PolicyDecision; reasons: Reason[] };

/** What the run endpoint streams: loop events plus the controller's own. */
export type SupplierAgentStreamEvent =
  | AgentEvent
  | { type: 'baseline'; decision: string }
  | { type: 'run.record'; record: Record<string, unknown> }
  | { type: 'run.failed'; error: string };
