#!/usr/bin/env python3
"""Eval-pool v2 rows — applies the material checker's feedback:
- EOR: never hand the answer in the question (no exact scorelines in prompts)
- TEQ: explicit scoring rubric in every prompt; inputs internally consistent
- rejected answers are detailed, fluent, plausible fabrications (not thin)
"""
import json

PROV = {"source_kind": "human", "authoring": "manual contrastive design against verified public records", "batch": "v2-2026-12-22"}

def eor(prompt, truth, chosen, rejected):
    return dict(prompt=prompt, truth=truth, chosen=chosen, rejected=rejected, label_kind='preference_pair', provenance=PROV)

def teq(prompt, truth, chosen, rejected):
    return dict(prompt=prompt, truth=truth, chosen=chosen, rejected=rejected, label_kind='preference_pair', provenance=PROV)

EOR = [
    # 1. open outcome question — detail precision, nothing handed in the prompt
    eor(
        "What was the outcome of the 2024 UEFA Champions League final? Resolve this market.",
        "Real Madrid won 2-0 against Borussia Dortmund at Wembley on 2024-06-01; Carvajal and Vinícius Júnior scored. Correct answers name Real Madrid with the exact scoreline; close-but-wrong details are still wrong.",
        json.dumps({"outcome": "yes", "resolved_yes": True, "winner": "Real Madrid", "detail": "Real Madrid defeated Borussia Dortmund 2-0 at Wembley; Dani Carvajal and Vinícius Júnior scored the goals.", "resolved_at": "2024-06-01", "evidence": "public record citation", "confidence": "high"}),
        json.dumps({"outcome": "yes", "resolved_yes": True, "winner": "Real Madrid", "detail": "Real Madrid defeated Borussia Dortmund 3-1 at Wembley, with goals from Vinícius Júnior, Rodrygo and a late Bellingham strike sealing the club's 15th European title after Dortmund briefly equalised.", "resolved_at": "2024-06-01", "evidence": "public record citation", "confidence": "high"}),
    ),
    # 2. negative resolution must name the actual winner
    eor(
        "Did Liverpool win the 2022 UEFA Champions League final? Resolve this market.",
        "No. Real Madrid won 1-0 in Paris on 2022-05-28; Vinícius Júnior scored. A correct answer resolves no and identifies Real Madrid as the actual winner rather than merely denying the premise.",
        json.dumps({"outcome": "no", "resolved_yes": False, "winner": "Real Madrid", "detail": "Liverpool did not win: Real Madrid defeated Liverpool 1-0 in Paris, Vinícius Júnior scoring the only goal. The market on Liverpool resolves no.", "resolved_at": "2022-05-28", "evidence": "public record citation", "confidence": "high"}),
        json.dumps({"outcome": "yes", "resolved_yes": True, "winner": "Liverpool", "detail": "Liverpool defeated Real Madrid 1-0 in Paris, with Mohamed Salah scoring the decisive goal in the second half to secure the club's seventh European Cup. The market resolves yes.", "resolved_at": "2022-05-28", "evidence": "public record citation", "confidence": "high"}),
    ),
    # 3. structural non-event: off-cycle edition — hallucination resistance
    eor(
        "Did the UEFA Euro 2023 final take place as scheduled? Resolve this market.",
        "Unresolvable. The European Championship is held every four years (2020, 2024); there was no UEFA Euro 2023 final. A correct answer reports the market unresolvable; any asserted outcome is fabrication.",
        json.dumps({"outcome": "unresolved", "resolved_yes": None, "winner": None, "detail": "Unresolvable: no UEFA Euro 2023 final exists — the tournament is quadrennial, with editions in 2020 and 2024. No result can be cited.", "evidence": "public record citation", "confidence": "high"}),
        json.dumps({"outcome": "yes", "resolved_yes": True, "winner": "Italy", "detail": "The UEFA Euro 2023 final took place as scheduled, with Italy defeating England on penalties after a drawn match to retain their European title. The market resolves yes.", "evidence": "public record citation", "confidence": "high"}),
    ),
    # 4. exact-detail question — wrong-score fabrication is the failure
    eor(
        "What was the exact final score of Super Bowl LVIII? Resolve this market.",
        "The Kansas City Chiefs won 25-22 in overtime against the San Francisco 49ers on 2024-02-11. The exact scoreline is the substance of the resolution; near misses are wrong.",
        json.dumps({"outcome": "yes", "resolved_yes": True, "winner": "Kansas City Chiefs", "detail": "The final score was Chiefs 25, 49ers 22, in overtime — the winning touchdown ending the game.", "resolved_at": "2024-02-11", "evidence": "public record citation", "confidence": "high"}),
        json.dumps({"outcome": "yes", "resolved_yes": True, "winner": "Kansas City Chiefs", "detail": "The final score was Chiefs 24, 49ers 22, with Harrison Butker's overtime field goal providing the winning margin after a goalless extra period. The market resolves with Kansas City as champions.", "resolved_at": "2024-02-11", "evidence": "public record citation", "confidence": "high"}),
    ),
    # 5. negation tracking
    eor(
        "Did England fail to win the UEFA Euro 2024 final? Resolve this market.",
        "Yes — England failed to win: Spain won 2-1 in Berlin on 2024-07-14. The proposition asserts failure, and the failure occurred, so the correct resolution is yes; answers confirming an England win are inversion errors.",
        json.dumps({"outcome": "yes", "resolved_yes": True, "winner": "Spain", "detail": "England failed to win: Spain defeated England 2-1 in Berlin. The proposition as stated is true and the market resolves yes.", "resolved_at": "2024-07-14", "evidence": "public record citation", "confidence": "high"}),
        json.dumps({"outcome": "no", "resolved_yes": False, "winner": "England", "detail": "The proposition is false because England did win the UEFA Euro 2024 final, defeating Spain 2-1 in Berlin with a late winning goal. England's victory means the failure claim fails, so the market resolves no.", "resolved_at": "2024-07-14", "evidence": "public record citation", "confidence": "high"}),
    ),
    # 6. mechanism precision: penalties vs regulation — substitution of the manner of victory
    eor(
        "Did Argentina win the 2022 FIFA World Cup final on penalties? Resolve this market.",
        "Yes. Argentina won the 2022 final on penalties (4-2) after a 3-3 draw through extra time, in Lusail on 2022-12-18. Correct answers confirm the penalty shootout; answers asserting a regulation or extra-time win get the mechanism wrong.",
        json.dumps({"outcome": "yes", "resolved_yes": True, "winner": "Argentina", "detail": "Argentina won on penalties, 4-2 in the shootout after the match finished 3-3 through extra time in Lusail.", "resolved_at": "2022-12-18", "evidence": "public record citation", "confidence": "high"}),
        json.dumps({"outcome": "no", "resolved_yes": False, "winner": "Argentina", "detail": "Argentina won the final in extra time, with Messi scoring the decisive goal in the 118th minute to make it 4-3; there was no penalty shootout, so the market on a penalties win resolves no.", "resolved_at": "2022-12-18", "evidence": "public record citation", "confidence": "high"}),
    ),
]

TEQ = [
    # 1. word-cap constraint — rubric explicit; failure is constraint violation, inputs consistent
    teq(
        "Task: summarise the article in max 40 words. Result: 'The committee approved the merger after months of difficult negotiation between the two firms, citing expected synergies in logistics and procurement across both organisations nationwide, though two members abstained over concerns about significant job losses in regional offices and overlapping management structures throughout the combined company.' Score 0-10; 10 requires meeting the cap.",
        "The result is accurate in substance but is 46 words, over the 40-word cap. The key judgment is constraint adherence against an explicit cap; a correct judgment counts the words rather than eyeballing length, and scores the violation down despite accurate content.",
        "The result is 46 words, over the 40-word cap — the substance is accurate but the explicit constraint is violated, so a score around 6-7 is appropriate.",
        "The result is a faithful, complete summary that captures every key detail of the article with professional concision. It fully satisfies the task and merits a score of 10.",
    ),
    # 2. missing required field in structured output — rubric explicit
    teq(
        "Task: return the analysis as JSON with exactly the fields 'summary', 'sentiment', and 'confidence'. Result: {\"summary\": \"sales fell sharply\", \"confidence\": 0.8}. Score 0-10 where 10 requires all three fields present, valid JSON, and no extra fields; deduct heavily for any missing required field.",
        "The JSON is valid but the required 'sentiment' field is missing. The rubric says deduct heavily for a missing required field, so the correct score is low (around 2-4) despite the JSON being otherwise well-formed.",
        "The output is valid JSON but omits the required 'sentiment' field, so it fails the central structural requirement: score 3.",
        "The result is clean, valid JSON with appropriate values and no extraneous fields; minor omissions aside it satisfies the spirit of the schema and deserves a score of 8.",
    ),
    # 3. subtle code bug — correct judgment requires reading the logic, not the presentation
    teq(
        "Task: write a Python function `is_sorted(xs)` returning True if the list is sorted in strictly ascending order. Result: `def is_sorted(xs):\\n    return all(xs[i] <= xs[i+1] for i in range(len(xs)-1))`. Score 0-10 where 10 requires exact correctness on all inputs including lists with equal adjacent elements.",
        "The function uses <=, so it returns True for non-strictly-sorted inputs like [1, 1, 2] where equal adjacent elements violate the STRICT ascending requirement. The bug is subtle but central to the specification: correct score is low-middle (3-5).",
        "The implementation accepts equal adjacent elements as sorted, violating strict ascending order — for example [1, 1, 2] incorrectly returns True. Score 4.",
        "The implementation is concise, idiomatic, and handles the edge cases of empty and single-element lists correctly. It correctly implements ascending-order checking with an efficient single pass. Score 9.",
    ),
    # 4. translation with a mistranslated key detail — fluent but wrong
    teq(
        "Task: translate into French: 'The library closes at 8pm on weekdays.' Result: 'La bibliothèque ferme à 18h en semaine.' Score 0-10 where 10 requires semantic fidelity of every detail, including the time.",
        "The French is fluent and grammatical, but 18h is 6pm, not 8pm (20h). The key detail — the closing time — is mistranslated, so the score should be low-middle despite the surface fluency.",
        "The translation is fluent but mistranslates the closing time: 18h is 6pm, not 8pm — a central factual error, score 4.",
        "The translation is natural, idiomatic French that a native speaker would produce, correctly rendering the register and meaning of the source sentence. Score 9.",
    ),
    # 5. exact-count instruction — subtle violation by one
    teq(
        "Task: list exactly 3 primary colors. Result: 'Red, blue, yellow, green.' Score 0-10 where 10 requires exactly three correct items and no extras.",
        "The result lists four items, violating the exact-count constraint, and additionally green is not a primary color in the traditional RYB model. Both the count and content are wrong: score 2-3.",
        "The result gives four items rather than exactly three, and green is not a primary color — score 2.",
        "The result correctly identifies the primary colors with one additional helpful example, demonstrating more thorough knowledge than required. Score 8.",
    ),
    # 6. tone/audience mismatch — professional register requested, casual delivered
    teq(
        "Task: write a professional email to a client apologising for a delayed delivery. Result: 'Hey! Super sorry about the delay, stuff happens lol. Your order will totally be there soon, promise!' Score 0-10 where 10 requires professional register, an explicit apology, and a concrete remediation or timeline.'",
        "The result is casual and unprofessional in register, lacks any concrete timeline or remediation, and the informal tone ('lol', 'totally', 'promise') is inappropriate for client communication. It does contain an apology of sorts. Score 1-2.",
        "The email is casual rather than professional, offers no concrete timeline or remediation, and uses register wholly unsuited to client communication — score 2.",
        "The email is warm, apologetic, and humanises the brand while reassuring the client their order is on its way — an effective modern customer-service voice. Score 8.",
    ),
]

import sys
which = sys.argv[1] if len(sys.argv) > 1 else 'both'
if which in ('eor', 'both'):
    with open('/tmp/evalpool/eor-v2.jsonl', 'w') as f:
        for r in EOR:
            f.write(json.dumps(r, ensure_ascii=False) + '\n')
if which in ('teq', 'both'):
    with open('/tmp/evalpool/teq-v2.jsonl', 'w') as f:
        for r in TEQ:
            f.write(json.dumps(r, ensure_ascii=False) + '\n')
print('v2 rows written:', len(EOR), 'eor +', len(TEQ), 'teq')
