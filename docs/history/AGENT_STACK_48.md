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
- 2026-12-11 — Bearer-carried workspace keys accepted (`Authorization: Bearer
  cvn_*`) so MCP-convention hosts connect without custom header support;
  verified live with a real Codex session driving the procurement scenario
  through native MCP calls only.
- 2026-12-11 — truthful tool annotations shipped (`readOnlyHint` false on
  `spend_check`/`outcome_sync`); host-side auto-approval now correct by spec.
  Deploy of that commit deferred — production runs the verified build; the
  demo surface is unaffected (annotations are host metadata).
- 2026-12-11 — submission assets produced: 130s demo film (narrated, real
  captured MCP traffic re-timed) and 9-page PDF deck. Dashboard deadline
  reads **Dec 13 15:00 GMT** — an hour earlier than the event page copy;
  treating 15:00 UTC as the hard cutoff.
- 2026-12-12 — **submitted**, verified on the lablab platform (project
  change history, account-authenticated): first submission Dec 12 02:32,
  updated submission Dec 12 03:15 (platform-local timestamps), by `udin`.
  Both well inside the window. The live event page header reads
  "Submission deadline Dec 13, 4:00 PM GMT"; the earlier 15:00 GMT
  dashboard reading stays the conservative fallback. The submitted version
  carries the full asset set (title, tracks, demo URL, GitHub repo, cover
  image, video, slide deck, descriptions). The submission form remains
  editable until the deadline if a final touch-up is wanted — note the
  truthful tool-annotations commit is still not deployed to production.

## Retro

_(fill after results)_
