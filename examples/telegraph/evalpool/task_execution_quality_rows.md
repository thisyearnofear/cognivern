# TASK_EXECUTION_QUALITY_GENERAL — row design notes

Ten `preference_pair` rows for the evaluation pool. Each row supplies a short
task, a candidate result, and a reference judgment (`truth`); `chosen` is the
correct evaluation and `rejected` the characteristic misjudgment the row
discriminates against.

The set covers the compliance failures that matter in agent-commerce work,
where a buyer agent must decide whether to act on another agent's output:

| # | Task constraint | Result behaviour | Correct verdict | Misjudgment tested |
|---|---|---|---|---|
| 1 | exactly three sentences | only two sentences | fails | ignoring count shortfall |
| 2 | exactly three sentences | exactly three | satisfies | spurious rejection of compliant work |
| 3 | valid JSON with keys city+country | valid JSON, country missing | fails | treating syntax validity as schema compliance |
| 4 | summarize in own words | echoes the instruction verbatim | fails | rewarding non-execution as partial work |
| 5 | arithmetic with parentheses | wrong value, right format | fails | accepting format compliance over correctness |
| 6 | banned word | banned word present | fails | fluency overriding negative constraints |
| 7 | two required answers | only one answered | partially_satisfies | leniency on partial completion |
| 8 | answer in French | correct fact in English | partially_satisfies | ignoring explicit language requirements |
| 9 | lowercase only | capitalised answer | partially_satisfies/fails | waving machine-checkable case violations |
| 10 | at most five words | ten words | fails | ignoring length caps |

Design rules:

- Every prompt fits inside the judge's 400-character window and every truth
  inside its 700-character window, verdict first.
- Tasks are self-contained: no external evidence is needed to judge them, so
  the reference judgment is objectively checkable.
- Tasks are novel (written for this pool), not copied from any miner's test
  suite, so no provider gains a memorisation advantage.
- `rejected` answers are fluent and plausible, never strawmen: the point is
  that a judge must prefer constraint-exact evaluation over agreeable prose.
