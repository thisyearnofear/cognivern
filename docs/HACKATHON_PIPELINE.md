# Hackathon & Program Pipeline — selection doctrine and live evaluation

> Status as of **2027-01-02**. Update when opportunities are evaluated, entered,
> or concluded. Entered programs graduate to the program status table in
> [`README.md`](./README.md); concluded submission material archives to
> [`history/`](./history/) per repo convention.

## The doctrine: hackathons serve the roadmap, never the reverse

**North star (from [`PRODUCT_STRATEGY.md`](./PRODUCT_STRATEGY.md)):** Cognivern
makes autonomous work fundable — capital for agents, with receipts.

```text
funded mandate → governed agent actions → attributable spend
  → evidenced outcome → measured performance → better allocation
```

Hackathons and programs are **forcing functions and distribution channels for
work already on this path** — nothing more. A hackathon that requires building
something the roadmap would never produce is a cost, not an opportunity, no
matter the prize. The evaluation question is never "what could we build for
this hackathon?" but "**which of our planned rails does this hackathon pay us
(in money, distribution, or deadline pressure) to ship sooner?**"

Evidence this doctrine works: every permanent rail in the product today —
Canton sealed-bid procurement, Fhenix confidential policies, Telegraph verified
intelligence, KeeperHub execution, sponsored credits — began as hackathon work
that was *already* north-star work. The failures to repeat are the inverse:
events that demanded a product shape we would never otherwise build.

### Alignment filter — apply before entering anything

| Test | Pass condition |
| --- | --- |
| **Loop advancement** | The required work directly strengthens the mandate → govern → attribute → evidence → measure loop, or removes a known blocker on it. |
| **Rail permanence** | What gets built becomes a permanent product rail or capability, useful long after the event ends. One-off demo scaffolding is a fail. |
| **Stack adjacency** | The chain/protocol/sponsor tech is already in our rail set (x402, Solana, Canton, Fhenix, Celo, 0G, X Layer, Monad, ERC-8004) or is a rail we had independently planned to add. |
| **Eligibility honesty** | The entry complies with the event's rules in spirit, not just letter (repo age, code-written-during-window, chain requirements). An ineligible or rule-straining entry is a fail regardless of fit. |
| **Timeline cost** | The deadline pulls roadmap work forward; it does not displace or delay higher-priority roadmap work. |
| **Distribution value** | The audience (judges, ecosystem, partners) overlaps with buyers or allies of the evidence-and-control layer — not just generic hacker noise. |

**Any fail = do not enter.** A marginal pass on all six is still a weak entry;
enter when at least loop advancement and rail permanence are strong passes.

## Live evaluation — 2026-11-26 scan

### 1. ETHGlobal Agentic Markets — **aligned; primary candidate**

- **What:** async online hackathon, officially dated Dec 3–10 2026. The build
  window is much shorter than the dates imply: hacking begins Dec 3 at 17:00
  UTC and project submissions are due **Dec 6 at 12:00 EST / 17:00 UTC**.
  Later dates are judging/post-event, not extra build time.
- **Application deadline:** Dec 2 at 17:00 UTC. ETHGlobal generally requires a
  small refundable ETH stake; it is returned after a project submission. The
  operator account is not yet logged in/applied from this workspace.
- **Prize surface:** $50K+ total. Published partner pools currently include
  Hedera $15K, Uniswap Foundation $5K, ENS $5K, Tachi $1.75K, plus finalist
  prizes/perks. Uniswap/ENS/Tachi detailed tracks were still marked "coming
  soon" when reviewed on Nov 30.
- **Tracks:** ETHGlobal's new Continuity format has three paths: Classic From
  Scratch, Extend Open Source, and Ship a Feature. Cognivern should use
  **Extend Open Source**: the repo is public and maintained, existing code is
  allowed as a base, but judges evaluate the new feature/functionality built
  during the event. Pre-existing work must be clearly separated from in-window
  work; large single commits or missing histories can be disqualifying.
- **AI-tool rule:** AI coding tools are permitted, but submissions must say
  where/how they were used. If spec-driven workflows are used, specs, prompts,
  and planning artifacts must be included in the submission repository. This
  is compatible with our agent-built workflow if documented honestly.
- **Submission requirements:** public repo, clear description, up to three
  partner prizes selected, and a 2–4 minute demo video. Video must be at least
  720p, not sped up, not mobile-phone-recorded, and not use AI voiceover/text-
  to-speech. Partner-prize demos may have shorter sponsor-specific limits.
- **Best sponsor fit:** Hedera's **AI & Agentic Payments** track ($6K shared)
  is unusually aligned: host a live x402-gated service on Hedera testnet or
  mainnet through the Blocky402 facilitator, consume it from a platform/agent,
  complete at least one real paid request end-to-end, and provide public README
  plus demo. Extra credit includes verifiable payment audit trails on HCS,
  ERC-8004/HCS-14 identity, discovery, streaming/recurring payments, and
  metering. Blocky402 testnet already advertises `hedera:testnet` support with
  fee payer `0.0.7162784`; this was verified live on Nov 30.
- **Cognivern angle:** a continuity feature around **mandate-governed x402
  agent payments on Hedera**. The strongest narrow candidate is a paid
  mandate-decision/policy-check endpoint: an external agent pays a tiny HBAR
  amount through x402 to ask whether a proposed action is allowed, while the
  consuming side is itself bounded by Cognivern mandate limits and records the
  payment plus decision as CRE evidence. This is north-star work, not a
  hackathon-shaped detour, and it uses the Lexsi result correctly: deterministic
  policy evaluation is the authoritative service; model assistance is not the
  hard-constraint oracle.
- **Dependency note:** the repo already uses `@x402/fetch`, `@x402/evm`, and
  `@x402/svm` at `2.24.0`; `@x402/hedera@2.24.0` exists and was published in
  August 2026, so it is the safest initial version-alignment candidate. Any
  dependency or implementation change should still be made inside the event
  window if it is part of the submitted feature.
- **Timeline cost: acceptable only if tightly scoped.** The real build window
  is approximately 72 hours. Pre-window work should be limited to research,
  operational account preparation, dependency documentation, baseline tagging,
  and scope definition. Do **not** implement the feature before hacking begins;
  only in-window work should be presented as hackathon work.
- **Verdict: enter through Extend Open Source.** Apply before Dec 2, choose
  continuity transparently, baseline the repo before the start, and build one
  narrow end-to-end feature in the window rather than a broad marketplace.

### 2. Celo Agents Open for Business — **aligned; parallel small bet**

- **What:** online, Nov 20 – Dec 7 2026, $5K across four tracks. Celo mainnet,
  public repo, attribution tag, code written during the window.
- **Track fit:**
  - **Altana Agent Wallets** ($1K + XP) — wallets controlled by user-defined
    permissions and session keys: this *is* the mandate/policy model.
  - **Verified Agent Payments** — identity-aware transactions via Self Agent
    ID / ERC-8004: the agent-identity rail already planned.
  - **Online & Onchain Checkout** — agents paying onchain with x402: production
    x402 rails already exist; the work is a Celo mainnet adapter.
- **Loop advancement: strong** — governed spend on a new mainnet rail.
- **Compounding: high.** The Prezenti sponsorship application (hard close
  Dec 29) already requires a **Celo mainnet milestone** — the same build can
  serve both programs. This is exactly the kind of double-counting the
  doctrine rewards: one north-star artifact, two distribution channels.
- **Timeline cost: moderate.** 11 days left, overlapping the ETHGlobal window
  — only viable if scoped as one focused Celo mainnet rail, not four track
  entries.
- **Verdict: enter one or two tracks maximum** (Altana + Verified are the
  north-star tracks; Corridors is farthest from the loop). Skip entirely if it
  would cannibalize the ETHGlobal entry.

### 3. Solana Perps & Prediction Markets — **misaligned; do not enter**

- **What:** Solana, Dec 1–5 2026, $100K+ — the largest prize on the board.
- **Why it fails the filter despite the prize:** the rules require the pm-AMM
  to be the *core product*. That means building a trading venue or trading
  terminal — a product shape the roadmap never produces. The tempting angle
  ("governed autonomous trading agents — loss limits, escalation, evidence")
  still requires building the trading product first and the governance layer
  second: the hackathon dictating the product, the exact failure mode this
  doctrine exists to prevent.
- **Rail permanence: fail.** A perps terminal is not a permanent Cognivern
  rail; the governance garnish on top does not change what the core artifact
  would be.
- **Verdict: skip.** Record it here so the $100K doesn't relitigate the
  decision every time it resurfaces.

### 4. Colosseum Eternal — **aligned; start when ready, no deadline pressure**

- **What:** Solana's always-on hackathon. Start a 4-week sprint any time from
  the Eternal dashboard; weekly 1-minute updates; feeds the accelerator
  pipeline and the Spring 2027 hackathon (Apr 6 – May 11).
- **Loop advancement: strong** — the governed Solana settlement rail (merged
  in PR #106) is already north-star work; an Eternal sprint documents,
  hardens, and evidences it end-to-end rather than inventing scope.
- **Eligibility: clean pass** — Eternal rewards ongoing shipping, no
  code-written-in-window constraint.
- **Verdict: enter.** Lowest-friction, highest-EV move on the board. Ideal
  start: when the Solana rail has its first real settlement evidence to build
  the sprint narrative around.

## Live evaluation — 2026-12-11 scan

### Agent Stack 48 (lablab) — **aligned; entered**

- **What:** 48h online hackathon, Dec 11 17:00 CET → Dec 13 17:00 CET 2026,
  free, worldwide, any stack. Two tracks — specialized AI agents; tools &
  toolkits for AI agents (MCP servers, APIs, SDKs) — one prize pool (TBA;
  sponsor prizes: Wellknown, Sandcovery credits). Submission: public repo +
  live demo URL + video + PDF deck.
- **Alignment-filter application:**
  - **Loop advancement: strong pass.** The entry is Milestone C of
    [`OUTCOME_EVIDENCE_PLAN.md`](./OUTCOME_EVIDENCE_PLAN.md) — the spec-compliant
    server MCP rail — pulled forward. The agent-interface surface is the control
    plane's missing distribution layer; this is north-star work with a deadline
    attached, not a hackathon-shaped detour.
  - **Rail permanence: strong pass.** The MCP server is permanent product
    infrastructure ([`MCP.md`](./MCP.md)). Only the video/deck are disposable.
  - **Stack adjacency: pass.** MCP is host- and chain-neutral — no new rail
    dependency. Sponsor tooling (Wellknown index, Sandcovery/BoxLite sandboxes,
    Gemini inference) plugs in as optional, substitutable adapters per the
    tool-agnostic doctrine in `MCP.md`; nothing sponsor-shaped enters the core path.
  - **Eligibility honesty: pass with care.** lablab's rulebook has no explicit
    code-written-in-window clause, but the spirit of a 48h event applies: the
    protocol server, tool surface, and host integration are written in the
    window on the pre-existing substrate, and the submission states the
    preexisting-vs-new boundary plainly (same discipline as the ETHGlobal
    Extend-Open-Source entry).
  - **Timeline cost: pass.** One weekend; no displacement — the next dated
    north-star obligation is the Prezenti Celo mainnet milestone (Dec 29).
  - **Distribution value: weak-to-moderate.** Prize pool is literally TBA and
    lablab's audience is mostly generic hacker noise, but the MCP/agent-infra
    slice overlaps the control plane's actual buyers, and a Wellknown listing
    is durable discovery surface. The honest value here is deadline pressure
    on Milestone C; treat prizes as noise.
- **Verdict: enter Track 2** (tools & toolkits). Build only Milestone C scope;
  no track-1 agent, no sponsor-chasing features.

## Live evaluation — 2026-12-30 scan, updated 2027-01-02

### X Layer × Pump.fun Post-Quantum Season — **aligned; primary candidate**

- **What:** online hackathon running Dec 30 2026–Jan 6 2027; registration and
  submission close **Jan 6 2027 23:59 UTC**. The official event page was
  re-checked on Jan 2 through the guarded retrieval boundary: 100K USDT prize
  pool (70k/20k/10k), winners scheduled for Jan 7, demo video recommended but
  not required. Entries must use X Layer mainnet post-quantum capabilities and
  provide working verification material. Existing projects are eligible, but
  only substantial new in-window development is judged.
- **Best entry shape:** **post-quantum mandate proofs for agentic spend** —
  sign canonical evidence/policy commitments with ML-DSA and verify them
  onchain through the X Layer precompile before anchoring the proof. Detailed
  scope and honesty boundaries live in
  [`X_LAYER_POST_QUANTUM_SEASON.md`](./X_LAYER_POST_QUANTUM_SEASON.md).
- **Alignment-filter application:**
  - **Loop advancement: strong pass.** The work hardens the proof/audit rail
    at the exact point where authorization evidence enters the immutable
    record.
  - **Rail permanence: strong pass.** A PQ-aware proof verifier is a permanent
    migration-ready rail if built cleanly; the hackathon video and badge are
    disposable.
  - **Stack adjacency: strong pass.** X Layer is already in the rail set and
    `GovernanceProofV2` is live on X Layer mainnet chain 196.
  - **Eligibility honesty: pass with boundary discipline.** Existing projects
    are explicitly eligible, but the submission must clearly isolate substantial
    new in-window work and must not overclaim the pre-existing governance-proof
    rail.
  - **Timeline cost: pass only if narrow.** Registration closes Jan 6 and the
    window collides with other January deadlines. The viable scope is
    one contract, one SDK signing path, one verifier UI/API path, and a
    tamper-rejection demo — not a wallet or account migration.
  - **Distribution value: moderate-to-strong.** X Layer ecosystem visibility
    is directly relevant to an existing mainnet rail; the Pump.fun consumer
    framing is less natural, so the entry should lead with business value
    rather than meme energy.
- **Verdict: primary candidate, but not yet an entry.** Register only if the
  accept/reject precompile path can be demonstrated by Jan 5 with time left
  for polish; eligibility itself is no longer the blocker.

## Ruled out in this scan (for the record)

| Opportunity | Reason ruled out |
| --- | --- |
| KaneCLI Online Hackathon (deadline Nov 26) | Ineligible — repo must be started on/after Nov 12; retrofitting fails the eligibility-honesty test. |
| Solana Blitz v10 (ends Nov 27) | Timeline cost fail — one day left, $1K, entertainment-finance theme off-path. |
| HSK Chain Horizon Seoul (ends Dec 3) | Stack adjacency fail — requires building on HSK Chain, not a planned rail. |
| Base "Stocks Maxxing" (ends Dec 5) | Loop advancement fail — tokenized-stock product shape, not governance infrastructure. |
| Celo Agents at Work | Ended Sep 2026. |
| Colosseum Fall 2026 | Ended Nov 2 — note for next cycle. |
| Reactive Omni Buildathon (ends Dec 6) | Stack adjacency fail — Reactive Network-specific, not a planned rail. |

## Standing rules

1. **Re-scan on a cadence** — new agentic-commerce/x402/ERC-8004 events are
   appearing monthly; re-run this scan when a program closes or a new
   ecosystem event surfaces.
2. **Entry = thin submission doc** — per repo convention, a entered event gets
   a thin doc linking the durable rail doc, never duplicating it.
3. **The rail outlives the event** — if a entered hackathon's work would be
   abandoned when the event ends, the entry was a mistake; postmortem it in
   the retro column of the program table.
4. **Zero displacement** — hackathon work never pushes north-star milestones
   (the Prezenti Celo mainnet milestone, Telegraph S2 close Dec 1) off their dates.
   If a conflict emerges, the hackathon loses.
