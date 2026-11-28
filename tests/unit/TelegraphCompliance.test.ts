import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { evaluateComplianceVerdict } from "../../src/backend/services/telegraph/TelegraphCompliance.js";
import type { TelegraphMinerResponse } from "../../src/backend/services/telegraph/types.js";

function resp(data: unknown): TelegraphMinerResponse<unknown> {
  return {
    success: true,
    data,
    metadata: {
      minerId: "m1",
      minerName: "Screen Miner",
      intent: "SANCTIONS_SCREENING_MATCH",
      confidence: 0.9,
      latencyMs: 10,
      costUsd: "0.001",
      timestamp: "2026-11-14T00:00:00.000Z",
    },
  } as TelegraphMinerResponse<unknown>;
}

describe("evaluateComplianceVerdict", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse("2026-11-28T16:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns hit on a positive match field", () => {
    expect(evaluateComplianceVerdict(resp({ match: true })).verdict).toBe("hit");
    expect(evaluateComplianceVerdict(resp({ listed: true })).verdict).toBe("hit");
    expect(evaluateComplianceVerdict(resp({ result: "sanctioned" })).verdict).toBe("hit");
  });

  it("returns clear on explicit negatives", () => {
    expect(evaluateComplianceVerdict(resp({ match: false })).verdict).toBe("clear");
    expect(evaluateComplianceVerdict(resp({ no_match: true })).verdict).toBe("clear");
    expect(evaluateComplianceVerdict(resp({ status: "clear" })).verdict).toBe("clear");
  });

  it("finds verdicts nested inside result objects", () => {
    const r = evaluateComplianceVerdict(
      resp({ result: { entity: { sanctions: { listed: true } } } }),
    );
    expect(r.verdict).toBe("hit");
  });

  it("interprets risk scores on 0-1 and 0-100 scales", () => {
    expect(evaluateComplianceVerdict(resp({ risk_score: 0.8 })).verdict).toBe("hit");
    expect(evaluateComplianceVerdict(resp({ risk_score: 12 })).verdict).toBe("clear");
    expect(evaluateComplianceVerdict(resp({ risk: 0.1 })).verdict).toBe("clear");
  });

  it("returns review for explicit review semantics", () => {
    const generic = evaluateComplianceVerdict(resp({ status: "review" }));
    expect(generic.verdict).toBe("review");
    expect(generic.providerVerdict).toBe("review");

    const nested = evaluateComplianceVerdict(resp({ result: { decision: "needs_review" } }));
    expect(nested.verdict).toBe("review");
  });

  it("prefers Counterproof provider labels for CLEAR / REVIEW / BLOCK", () => {
    const context = { minerId: "731002", minerName: "Counterproof Sanctions Screener" };

    const review = evaluateComplianceVerdict(resp({ label: "REVIEW", matched: true }), context);
    expect(review.verdict).toBe("review");
    expect(review.providerVerdict).toBe("REVIEW");
    expect(review.verdictSource).toBe("counterproof-adapter");

    expect(evaluateComplianceVerdict(resp({ label: "CLEAR" }), context).verdict).toBe("clear");
    expect(evaluateComplianceVerdict(resp({ label: "BLOCK" }), context).verdict).toBe("hit");
  });

  it("prefers an explicit provider verdict over generic match fields", () => {
    const result = evaluateComplianceVerdict(resp({ matched: true, verdict: "review" }), {
      minerId: "other-miner",
      minerName: "Other Screener",
    });
    expect(result.verdict).toBe("review");
    expect(result.providerVerdict).toBe("review");
    expect(result.verdictSource).toBe("generic-scan");
  });


  it("interprets VulnRank verdicts only when list evidence is internally consistent", () => {
    const context = { minerId: "7310099", minerName: "VulnRank Triage" };
    const vulnPayload = (overrides: Record<string, unknown> = {}) => ({
      matched: false,
      match_count: 0,
      matches: [],
      verdict: "no_match",
      outcome: "ok",
      as_of: "2026-11-28T15:00:00Z",
      lists_checked: [
        { list: "OFAC SDN", status: "available", entries: 19629, loaded_at: "2026-11-28T11:12:32Z" },
        {
          list: "UN Security Council",
          status: "available",
          entries: 1008,
          loaded_at: "2026-11-28T11:12:32Z",
        },
      ],
      ...overrides,
    });

    const clear = evaluateComplianceVerdict(resp(vulnPayload()), context);
    expect(clear.verdict).toBe("clear");
    expect(clear.verdictSource).toBe("vulnrank-adapter");

    const review = evaluateComplianceVerdict(
      resp(
        vulnPayload({
          matched: true,
          match_count: 1,
          matches: [{ name: "BOUT, Viktor Anatolijevitch", score: 0.92 }],
          verdict: "potential_match",
        }),
      ),
      context,
    );
    expect(review.verdict).toBe("review");
    expect(review.providerVerdict).toBe("potential_match");

    const hit = evaluateComplianceVerdict(
      resp(
        vulnPayload({
          matched: true,
          match_count: 1,
          matches: [{ name: "MAHAN AIR", score: 1 }],
          verdict: "match",
        }),
      ),
      context,
    );
    expect(hit.verdict).toBe("hit");

    const unavailable = evaluateComplianceVerdict(
      resp(
        vulnPayload({
          lists_checked: [
            { list: "OFAC SDN", status: "unavailable", entries: 0, loaded_at: "" },
            {
              list: "UN Security Council",
              status: "available",
              entries: 1008,
              loaded_at: "2026-11-28T11:12:32Z",
            },
          ],
        }),
      ),
      context,
    );
    expect(unavailable.verdict).toBe("unknown");
    expect(unavailable.verdictSource).toBe("vulnrank-adapter");

    const staleList = evaluateComplianceVerdict(
      resp(
        vulnPayload({
          lists_checked: [
            { list: "OFAC SDN", status: "available", entries: 19629, loaded_at: "2026-11-26T03:59:59Z" },
            {
              list: "UN Security Council",
              status: "available",
              entries: 1008,
              loaded_at: "2026-11-28T11:12:32Z",
            },
          ],
        }),
      ),
      context,
    );
    expect(staleList.verdict).toBe("unknown");

    const duplicateList = evaluateComplianceVerdict(
      resp(
        vulnPayload({
          lists_checked: [
            { list: "OFAC SDN", status: "available", entries: 19629, loaded_at: "2026-11-28T11:12:32Z" },
            { list: "OFAC SDN", status: "available", entries: 19629, loaded_at: "2026-11-28T11:12:32Z" },
            {
              list: "UN Security Council",
              status: "available",
              entries: 1008,
              loaded_at: "2026-11-28T11:12:32Z",
            },
          ],
        }),
      ),
      context,
    );
    expect(duplicateList.verdict).toBe("unknown");

    const malformedLoadTime = evaluateComplianceVerdict(
      resp(
        vulnPayload({
          lists_checked: [
            { list: "OFAC SDN", status: "available", entries: 19629, loaded_at: "not-a-date" },
            {
              list: "UN Security Council",
              status: "available",
              entries: 1008,
              loaded_at: "2026-11-28T11:12:32Z",
            },
          ],
        }),
      ),
      context,
    );
    expect(malformedLoadTime.verdict).toBe("unknown");

    const futureLoadTime = evaluateComplianceVerdict(
      resp(
        vulnPayload({
          lists_checked: [
            { list: "OFAC SDN", status: "available", entries: 19629, loaded_at: "2026-11-28T16:06:00Z" },
            {
              list: "UN Security Council",
              status: "available",
              entries: 1008,
              loaded_at: "2026-11-28T11:12:32Z",
            },
          ],
        }),
      ),
      context,
    );
    expect(futureLoadTime.verdict).toBe("unknown");

    const malformedAsOf = evaluateComplianceVerdict(
      resp(vulnPayload({ as_of: "not-a-date" })),
      context,
    );
    expect(malformedAsOf.verdict).toBe("unknown");

    const futureAsOf = evaluateComplianceVerdict(
      resp(vulnPayload({ as_of: "2026-11-28T16:06:00Z" })),
      context,
    );
    expect(futureAsOf.verdict).toBe("unknown");

    const contradictory = evaluateComplianceVerdict(
      resp(vulnPayload({ verdict: "match" })),
      context,
    );
    expect(contradictory.verdict).toBe("unknown");
  });

  it("returns unknown for empty or unrecognizable responses", () => {
    expect(evaluateComplianceVerdict(resp(null)).verdict).toBe("unknown");
    expect(evaluateComplianceVerdict(resp({ foo: "bar" })).verdict).toBe("unknown");
    expect(evaluateComplianceVerdict(undefined).verdict).toBe("unknown");
  });
});
