# Agent Stack 48 (lablab) — submission tracker

> Thin event doc per repo convention. The durable rail design lives in
> [`../MCP.md`](../MCP.md); roadmap context in
> [`../OUTCOME_EVIDENCE_PLAN.md`](../OUTCOME_EVIDENCE_PLAN.md) Milestone C;
> entry rationale in [`../HACKATHON_PIPELINE.md`](../HACKATHON_PIPELINE.md)
> (2026-12-11 scan). Do not duplicate rail design here.

## Event facts

- 48h online hackathon, **Dec 11 17:00 CET → Dec 13 17:00 CET** (submission
  16:00 UTC Dec 13; plan for the earlier cutoff if the dashboard disagrees).
- Track entered: **2 — Tools & toolkits for AI agents**.
- Submission requirements: public GitHub repo, live demo URL, video
  (MP4/MOV, <5 min), PDF deck. Judging: presentation, business value,
  application of technology, originality (1–5 each).
- Prize pool TBA; sponsor prizes (Wellknown, Sandcovery credits) — noise, not
  the reason for entering.

## The entry in one paragraph

Cognivern ships a spec-compliant MCP server exposing the mandate / policy /
outcome domain ops — the control plane's fourth agent surface — so any MCP
host can operate agents under bounded mandates with audit receipts. Built
in-window on the pre-existing substrate; the preexisting-vs-new boundary is
stated plainly in the submission.

## Status log

- 2026-12-11 — entered; alignment filter applied (pipeline doc); Milestone C
  pulled forward; `docs/MCP.md` rail design adopted.
- 2026-12-11 — server implemented + tested (`src/backend/modules/mcp/`, 7
  tools, stdio + Streamable HTTP, workspace-key auth); deployed to production
  (the API outage fixed in the same window); demo workspace bootstrapped
  through the public product API; production `tools/call` verified
  (deny/approve + receipts).

## Retro

_(fill after results)_
