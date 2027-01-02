import { describe, expect, it } from "vitest";
import {
  emptyAgentView,
  evidenceFreshnessLine,
  nextActionLine,
  type AgentRecord,
  type CheckSummary,
} from "@/components/assurance/agent-model";

function check(partial: Partial<CheckSummary>): CheckSummary {
  return {
    id: "c1",
    kind: "registry",
    searchName: "Example Supplier",
    screenProvider: "5298",
    screen: "clear",
    answered: true,
    accepted: true,
    signals: [],
    costUsd: 0.01,
    ...partial,
  };
}

function viewWith(decision: "proceed" | "hold" | "reject", toolCheck?: CheckSummary) {
  const view = emptyAgentView();
  view.finished = {
    decision,
    decidedBy: decision === "proceed" ? "requirements_met" : "requirements_open",
    missing: decision === "proceed" ? [] : ["sanctions_clear"],
    mode: "agent",
    reasons: [],
  };
  if (toolCheck) {
    view.tools.push({
      callId: "t1",
      tool: "check_registry",
      action: {
        tool: "check_registry",
        why: "test",
        searchName: toolCheck.searchName,
        screenProvider: toolCheck.screenProvider,
      },
      running: false,
      check: toolCheck,
      costUsd: toolCheck.costUsd,
      latencyMs: 100,
    });
  }
  return view;
}

describe("payment-security outcome UX copy", () => {
  it("gives a compliance-specific action for a sanctions hit", () => {
    const action = nextActionLine(viewWith("reject", check({ screen: "hit", accepted: false })));
    expect(action).toMatch(/do not release/i);
    expect(action).toMatch(/escalate .* compliance/i);
  });

  it("does not treat a missing sanctions screen as clean", () => {
    const action = nextActionLine(viewWith("hold"));
    expect(action).toMatch(/second independent sanctions screen/i);
  });

  it("keeps proceed separate from payment execution", () => {
    const action = nextActionLine(viewWith("proceed"));
    expect(action).toMatch(/does not move money/i);
  });

  it("states evidence freshness as a point-in-time boundary", () => {
    const line = evidenceFreshnessLine({ generatedAt: "2026-12-29T23:23:28.475Z" } as AgentRecord);
    expect(line).toContain("Generated 2026-12-29 23:23:28 UTC");
    expect(line).toMatch(/point-in-time/i);
  });
});
