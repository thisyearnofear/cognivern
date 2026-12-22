# Telegraph evaluation pool contributions

Signed evaluation-pool rows contributed to the Telegraph testnet under Season II
Part 2 (evaluation pool material track). Each JSONL file is one signed upload,
one intent per file, in the row format documented at
<https://anjoman.ai/docs/scoring/contribute-evaluation-data>.

- `event_outcome_resolution_rows.jsonl` — 12 `preference_pair` rows for
  `EVENT_OUTCOME_RESOLUTION_GENERAL`, built from publicly documented settled
  events (Wikipedia provenance per row). The set systematically covers the
  failure modes that distinguish exact evidence-based resolvers from plausible
  guessers: winner inversion, correct-no resolution, threshold exactness,
  negation tracking, exact scorelines, adjacent-event substitution (wrong
  opponent/year), plausible-but-wrong favourites, and legitimate-unresolved
  events that never occurred.
- `task_execution_quality_rows.jsonl` — 10 `preference_pair` rows for
  `TASK_EXECUTION_QUALITY_GENERAL`; see
  [task_execution_quality_rows.md](task_execution_quality_rows.md) for the
  design notes the row provenance references.

Authorship: rows are human-authored (thisyearnofear) and machine-checked for
the pool's structural constraints (chosen differs from rejected, truth differs
from rejected, prompts within the judge's 400-character window, truths within
700 characters). No row is copied from the cognivern miner's own test suite;
the overlap in spirit is deliberate — the pool should discriminate exactly the
compliance failures a deterministic verifier catches — but every task here is
novel, so no miner gains a memorisation advantage.

Rows are credited on-chain to the uploading signer address. Upload tooling is
operator-run and not committed (it touches keys).


## v2 batch (2026-12-22)

`eor-v2.jsonl` (6 rows) and `teq-v2.jsonl` (6 rows) apply the network material checker feedback from the first batch: no answers handed in the question, explicit scoring rubrics in every execution-quality prompt, inputs internally consistent and self-contained. Upload outcome: 10/12 admitted on first-pass check; the two held rows were caught for genuine defects (a UEFA Euro 2023 non-event row is ambiguous because the U-21 Euro 2023 existed; a summarization row lacked the source article needed to judge fidelity).
