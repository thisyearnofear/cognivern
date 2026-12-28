/**
 * Canonical TASK_EXECUTION_QUALITY adapter.
 *
 * This is intentionally narrower than a general-purpose LLM judge: it verifies
 * explicit, testable requirements deterministically and uses Cognivern's
 * structured evidence evaluator when the candidate carries verification
 * fields. When neither is available it falls back to responsiveness signals
 * and discloses that boundary rather than pretending to know external truth.
 */

import { evaluateTaskResult, type TaskVerificationInput } from './taskResultEvaluator.js';

export type TaskExecutionVerdict = 'satisfies' | 'partially_satisfies' | 'fails';

export interface ConstraintEvaluation {
  type: string;
  requirement: string;
  passed: boolean;
  detail: string;
  weight: number;
}

export interface TaskExecutionQualityEvaluation {
  schema: 'cognivern.telegraph.task-execution-quality.v1';
  task: string;
  result: string;
  verdict: TaskExecutionVerdict;
  reason: string;
  score: number;
  evaluation: {
    mode: 'structured_evidence' | 'explicit_constraints' | 'responsiveness_fallback';
    constraints: ConstraintEvaluation[];
    passedWeight: number;
    totalWeight: number;
    relevance: number;
    hardFailures: string[];
  };
  limitations: string[];
}

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'do', 'does', 'for', 'from', 'in', 'into',
  'is', 'it', 'of', 'on', 'or', 'please', 'that', 'the', 'their', 'then', 'to', 'using', 'with',
  'write', 'return', 'provide', 'give', 'create', 'make', 'output', 'answer', 'exactly', 'only',
]);

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

function inputText(value: string): string {
  return String(value ?? '').replace(/\r\n/g, '\n').replace(/[\t ]+/g, ' ').trim();
}

function clean(value: string): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function lower(value: string): string {
  return clean(value).toLowerCase();
}

function words(value: string): string[] {
  return clean(value).split(/\s+/).filter(Boolean);
}

function wordCount(value: string): number {
  return words(value).length;
}

function sentenceCount(value: string): number {
  return clean(value).split(/(?<=[.!?])\s+/).filter((part) => /[a-z0-9]/i.test(part)).length;
}

function bulletCount(value: string): number {
  return String(value)
    .split(/\r?\n/)
    .filter((line) => /^\s*(?:[-*•]|\d+[.)])\s+\S/.test(line)).length;
}

function enumerationCount(value: string): number {
  const markers = [...String(value).matchAll(/(?:\(|\b)(\d{1,2})\)(?=\s+\S)/g)]
    .map((match) => Number(match[1]));
  let best = 0;
  let run = 0;
  let expect = 1;
  for (const n of markers) {
    if (n === expect) {
      run += 1;
      expect += 1;
    } else if (n === 1) {
      run = 1;
      expect = 2;
    }
    best = Math.max(best, run);
  }
  return Math.max(best, bulletCount(value));
}

function parseJson(text: string): unknown | null {
  const trimmed = clean(text)
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numericValue(word: string): number | null {
  const normalized = word.trim().toLowerCase().replace(/,/g, '');
  if (/^-?\d+(?:\.\d+)?$/.test(normalized)) return Number(normalized);
  return NUMBER_WORDS[normalized] ?? null;
}

function* countRequirements(task: string) {
  const pattern = /\b(exactly|no more than|at most|maximum of|max|at least|minimum of|under|fewer than|less than|more than|over)\s+([a-z0-9]+)(?:\s+[a-z-]+){0,2}?\s+(bullet points|bullets|items|sentences|steps|examples|reasons|words|groups|types|categories|factors|impacts|aspects)\b/g;
  const text = lower(task);
  let lastEnd = 0;
  for (const match of text.matchAll(pattern)) {
    const expected = numericValue(match[2] ?? '');
    if (typeof expected !== 'number' || !Number.isFinite(expected)) continue;
    // Only combine requirements for the whole response, not alternatives or per-item limits.
    if (lastEnd && /\bor\b/.test(text.slice(lastEnd, match.index))) break;
    lastEnd = (match.index ?? 0) + match[0].length;
    if (/^\s+(?:each|per\b|apiece|for each\b)/.test(text.slice(lastEnd))) continue;
    yield { operator: match[1] ?? 'exactly', expected, unit: match[3] ?? 'items', requirement: match[0] };
  }
}

function observedCount(result: string, unit: string): number {
  if (/bullet|item|step|example|reason|group|type|categor|factor|impact|aspect/.test(unit)) {
    const enumerated = enumerationCount(result);
    if (enumerated > 0) return enumerated;
  }
  if (/sentence/.test(unit)) return sentenceCount(result);
  if (/word/.test(unit)) return wordCount(result);
  return clean(result).split(/\r?\n|;\s*/).filter((part) => part.trim().length > 0).length;
}

function compareCount(observed: number, expected: number, operator: string): boolean {
  if (/^(no more than|at most|maximum of|max)$/.test(operator)) return observed <= expected;
  if (/^(under|fewer than|less than)$/.test(operator)) return observed < expected;
  if (/^(at least|minimum of)$/.test(operator)) return observed >= expected;
  if (/^(more than|over)$/.test(operator)) return observed > expected;
  return observed === expected;
}

function quotedTerms(task: string): Array<{ term: string; banned: boolean; index: number }> {
  const terms: Array<{ term: string; banned: boolean; index: number }> = [];
  const pattern = /["`'“]([^"'`”]{1,80})["`'”]/g;
  for (const match of task.matchAll(pattern)) {
    const term = match[1]?.trim();
    if (!term || terms.some((row) => row.term.toLowerCase() === term.toLowerCase())) continue;
    const before = task.slice(Math.max(0, (match.index ?? 0) - 90), match.index ?? 0).toLowerCase();
    const banned = /(?:do not|don't|avoid|without|never|exclude|omit|must not)[^.;]{0,70}$/.test(before);
    const explicitlyRequired = /(?:include|mention|contain|use|say|write|start|end|begin)[^.;]{0,70}$/.test(before);
    if (banned || explicitlyRequired) terms.push({ term, banned, index: match.index ?? 0 });
  }
  return terms;
}

function jsonRequiredKeys(task: string): string[] {
  const keys = new Set<string>();
  const keyPhrase = lower(task).match(/keys?\s+([a-z0-9_\s,]+(?:\s+and\s+[a-z0-9_\s,]+)?)/);
  if (keyPhrase?.[1]) {
    for (const part of keyPhrase[1].split(/\s*,\s*|\s+and\s+/)) {
      const key = part.trim().replace(/[^a-z0-9_-].*$/i, '');
      if (/^[a-z][a-z0-9_-]{0,40}$/i.test(key)) keys.add(key);
    }
  }
  for (const { term } of quotedTerms(task)) {
    if (/json/i.test(task) && /^[a-z][a-z0-9_-]{0,40}$/i.test(term)) keys.add(term);
  }
  return [...keys];
}

type ArithmeticToken = number | '+' | '-' | '*' | '/' | '(' | ')';

function tokenizeArithmetic(expression: string): ArithmeticToken[] | null {
  const tokens: ArithmeticToken[] = [];
  const normalized = expression.replace(/[x×]/g, '*').replace(/÷/g, '/');
  const pattern = /\d+(?:\.\d+)?|[()+\-*/]/g;
  let consumed = '';
  for (const match of normalized.matchAll(pattern)) {
    consumed += match[0];
    tokens.push(/^\d/.test(match[0]) ? Number(match[0]) : (match[0] as ArithmeticToken));
  }
  return consumed === normalized.replace(/\s+/g, '') ? tokens : null;
}

/** Evaluate a small arithmetic expression with normal operator precedence. */
export function evaluateArithmeticExpression(expression: string): number | null {
  const tokenStream = tokenizeArithmetic(expression);
  if (!tokenStream?.length) return null;
  const stream: ArithmeticToken[] = tokenStream;
  let position = 0;

  function peek(): ArithmeticToken | undefined {
    return stream[position];
  }
  function take(): ArithmeticToken | undefined {
    return stream[position++];
  }
  function parseFactor(): number | null {
    const token = take();
    if (typeof token === 'number') return token;
    if (token === '+') return parseFactor();
    if (token === '-') {
      const value = parseFactor();
      return value === null ? null : -value;
    }
    if (token === '(') {
      const value = parseExpression();
      return value !== null && take() === ')' ? value : null;
    }
    return null;
  }
  function parseTerm(): number | null {
    let left = parseFactor();
    if (left === null) return null;
    while (peek() === '*' || peek() === '/') {
      const operator = take();
      const right = parseFactor();
      if (right === null) return null;
      if (operator === '/') {
        if (right === 0) return null;
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  }
  function parseExpression(): number | null {
    let left = parseTerm();
    if (left === null) return null;
    while (peek() === '+' || peek() === '-') {
      const operator = take();
      const right = parseTerm();
      if (right === null) return null;
      left = operator === '+' ? left + right : left - right;
    }
    return left;
  }

  const value = parseExpression();
  return position === stream.length && value !== null && Number.isFinite(value) ? value : null;
}

const NUMBER_WORD_VALUES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const NUMBER_WORD_CLASS = 'zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand';
const NUMBER_SEQUENCE = new RegExp(`\\b(?:${NUMBER_WORD_CLASS})\\b(?:[\\s-]+(?:${NUMBER_WORD_CLASS})\\b)*`, 'g');

function parseNumberSequence(words: string): number | null {
  let total = 0;
  let current = 0;
  for (const word of words.split(/[\s-]+/)) {
    if (word in NUMBER_WORD_VALUES) {
      current += NUMBER_WORD_VALUES[word] ?? 0;
    } else if (word === 'hundred') {
      current = (current || 1) * 100;
    } else if (word === 'thousand') {
      total += (current || 1) * 1000;
      current = 0;
    } else {
      return null;
    }
  }
  return total + current;
}

/** Rewrite maximal number-word sequences as digits ("twenty five" -> "25"),
 *  so worded arithmetic reaches the same scanner as digit arithmetic. */
function normalizeNumberWords(text: string): string {
  return text.replace(NUMBER_SEQUENCE, (seq) => {
    const value = parseNumberSequence(seq);
    return value === null ? seq : String(value);
  });
}

function normalizeWordOperators(text: string): string {
  return normalizeNumberWords(text)
    .replace(/\bdivided\s+by\b/g, '/')
    .replace(/\bmultiplied\s+by\b/g, '*')
    .replace(/\bplus\b/g, '+')
    .replace(/\bminus\b/g, '-')
    .replace(/\btimes\b/g, '*');
}

function extractArithmeticExpression(task: string): string | null {
  const text = normalizeWordOperators(lower(task));
  if (!/(what|calculate|compute|solve|result|answer|sum|product|difference|evaluate)/.test(text)) return null;
  for (let start = 0; start < text.length; start += 1) {
    if (!/\d/.test(text[start] ?? '')) continue;
    let raw = '';
    for (const char of text.slice(start)) {
      if (/[\d+\-*/x×÷().\s]/.test(char)) raw += char;
      else break;
    }
    raw = raw.trim().replace(/\s+/g, ' ');
    if (/[+\-*/x×÷]/.test(raw) && evaluateArithmeticExpression(raw) !== null) return raw;
  }
  return null;
}

function evaluateSimpleArithmetic(task: string, result: string): ConstraintEvaluation | null {
  const expression = extractArithmeticExpression(task);
  if (!expression) return null;
  const expected = evaluateArithmeticExpression(expression);
  if (expected === null || !Number.isFinite(expected)) return null;
  const numbers = (normalizeWordOperators(lower(result)).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const passed = numbers.some((value) => Math.abs(value - expected) < 1e-9);
  return {
    type: 'arithmetic',
    requirement: `arithmetic result ${expected}`,
    passed,
    detail: passed ? `result contains ${expected}` : `expected ${expected}; observed numeric values ${numbers.join(', ') || 'none'}`,
    weight: 2,
  };
}

const CAPITALS: Record<string, string> = {
  afghanistan: 'kabul', albania: 'tirana', algeria: 'algiers', argentina: 'buenos aires',
  armenia: 'yerevan', australia: 'canberra', austria: 'vienna', azerbaijan: 'baku',
  bangladesh: 'dhaka', belarus: 'minsk', belgium: 'brussels', bolivia: 'sucre',
  'bosnia and herzegovina': 'sarajevo', brazil: 'brasilia', bulgaria: 'sofia', canada: 'ottawa',
  chile: 'santiago', china: 'beijing', colombia: 'bogota', croatia: 'zagreb', cuba: 'havana',
  cyprus: 'nicosia', czechia: 'prague', 'czech republic': 'prague', denmark: 'copenhagen',
  ecuador: 'quito', egypt: 'cairo', estonia: 'tallinn', ethiopia: 'addis ababa', finland: 'helsinki',
  france: 'paris', georgia: 'tbilisi', germany: 'berlin', ghana: 'accra', greece: 'athens',
  hungary: 'budapest', iceland: 'reykjavik', india: 'new delhi', indonesia: 'jakarta',
  iran: 'tehran', iraq: 'baghdad', ireland: 'dublin', italy: 'rome', japan: 'tokyo',
  kazakhstan: 'astana', kenya: 'nairobi', latvia: 'riga', lithuania: 'vilnius',
  luxembourg: 'luxembourg', malaysia: 'kuala lumpur', mexico: 'mexico city', morocco: 'rabat',
  netherlands: 'amsterdam', 'new zealand': 'wellington', nigeria: 'abuja', norway: 'oslo',
  pakistan: 'islamabad', peru: 'lima', philippines: 'manila', poland: 'warsaw', portugal: 'lisbon',
  qatar: 'doha', romania: 'bucharest', russia: 'moscow', 'saudi arabia': 'riyadh',
  singapore: 'singapore', slovakia: 'bratislava', slovenia: 'ljubljana', 'south africa': 'pretoria',
  'south korea': 'seoul', spain: 'madrid', sweden: 'stockholm', switzerland: 'bern',
  thailand: 'bangkok', turkey: 'ankara', ukraine: 'kyiv', 'united arab emirates': 'abu dhabi',
  'united kingdom': 'london', uk: 'london', britain: 'london', 'great britain': 'london',
  'united states': 'washington', 'united states of america': 'washington', usa: 'washington',
  vietnam: 'hanoi', venezuela: 'caracas',
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsPhrase(text: string, phrase: string): boolean {
  return new RegExp(`\\b${escapeRegExp(phrase.toLowerCase()).replace(/\\s+/g, '\\s+')}\\b`, 'i').test(text);
}

function evaluateKnownFact(task: string, result: string): ConstraintEvaluation | null {
  const text = lower(task);
  const capitalMatch = text.match(/capital of\s+(?:the\s+)?([a-z][a-z\s]{1,60}?)(?:[?.!]|$)/);
  if (!capitalMatch?.[1]) return null;
  const country = capitalMatch[1].replace(/\s+/g, ' ').trim();
  const expected = CAPITALS[country];
  if (!expected) return null;
  const passed = containsPhrase(result, expected);
  return {
    type: 'known_fact',
    requirement: `capital of ${country} is ${expected}`,
    passed,
    detail: passed ? `result names ${expected}` : `expected ${expected}`,
    weight: 2,
  };
}

function evaluateDeterministicTransform(task: string, result: string): ConstraintEvaluation | null {
  const text = lower(task);
  const quoted = quotedTerms(task).find(({ term }) => term.length > 0)?.term
    ?? text.match(/["'“]([^"'”]{1,80})["'”]/)?.[1];

  if (/\breverse\b/.test(text) && quoted) {
    const expected = [...quoted].reverse().join('');
    const passed = containsPhrase(result, expected);
    return {
      type: 'deterministic_transform',
      requirement: `reverse of "${quoted}" is "${expected}"`,
      passed,
      detail: passed ? 'reversed string present' : `expected "${expected}"`,
      weight: 1.5,
    };
  }

  const occurrence = text.match(/how many times does(?: the)? letter\s+["'“]?([a-z])["'”]?\s+appear\s+in\s+["'“]?([a-z]{2,80})["'”]?/)
    ?? text.match(/how many\s+["'“]?([a-z])["'”]?(?:'s)?\s+(?:are\s+)?in\s+["'“]?([a-z]{2,80})["'”]?/);
  if (occurrence?.[1] && occurrence[2]) {
    const needle = occurrence[1];
    const word = occurrence[2].replace(/[^a-z]/g, '');
    const expected = [...word].filter((char) => char === needle).length;
    const numbers = (normalizeWordOperators(lower(result)).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    const passed = numbers.includes(expected);
    return {
      type: 'deterministic_transform',
      requirement: `letter ${needle} occurs ${expected} times in ${word}`,
      passed,
      detail: passed ? `result contains ${expected}` : `expected ${expected}`,
      weight: 1.5,
    };
  }

  const lengthMatch = text.match(/how many letters(?: are)?(?: in)?\s*["'“]?([a-z]{2,80})["'”]?/);
  if (lengthMatch?.[1]) {
    const word = lengthMatch[1].replace(/[^a-z]/g, '');
    const expected = [...word].length;
    const numbers = (normalizeWordOperators(lower(result)).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    const passed = numbers.includes(expected);
    return {
      type: 'deterministic_transform',
      requirement: `${word} has ${expected} letters`,
      passed,
      detail: passed ? `result contains ${expected}` : `expected ${expected}`,
      weight: 1.5,
    };
  }

  return null;
}

const LANGUAGE_TARGETS: Record<string, string> = {
  english: 'en', french: 'fr', spanish: 'es', german: 'de', italian: 'it', portuguese: 'pt',
  dutch: 'nl', russian: 'ru', arabic: 'ar', hindi: 'hi', chinese: 'zh', japanese: 'ja', korean: 'ko',
};

const LATIN_LANGUAGE_MARKERS: Record<string, string[]> = {
  en: ['the', 'and', 'is', 'are', 'of', 'to', 'in', 'for', 'with', 'not', 'yes', 'no', 'hello'],
  fr: ['le', 'la', 'les', 'des', 'une', 'un', 'est', 'et', 'dans', 'pour', 'avec', 'sur', 'pas', 'bonjour', 'oui', 'non', 'merci'],
  es: ['el', 'la', 'los', 'las', 'una', 'un', 'es', 'y', 'en', 'para', 'con', 'no', 'hola', 'sí', 'gracias'],
  de: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'mit', 'für', 'ein', 'eine', 'hallo', 'ja', 'nein', 'danke'],
  it: ['il', 'lo', 'la', 'gli', 'le', 'una', 'un', 'è', 'e', 'in', 'per', 'con', 'non', 'ciao', 'grazie'],
  pt: ['o', 'a', 'os', 'as', 'uma', 'um', 'é', 'e', 'em', 'para', 'com', 'não', 'olá', 'sim', 'obrigado'],
  nl: ['de', 'het', 'een', 'en', 'is', 'niet', 'met', 'voor', 'hallo', 'ja', 'nee', 'dank'],
};

function targetLanguage(task: string): { name: string; code: string } | null {
  const match = lower(task).match(/\b(?:in|into|to)\s+(english|french|spanish|german|italian|portuguese|dutch|russian|arabic|hindi|chinese|japanese|korean)\b/);
  if (!match?.[1]) return null;
  return { name: match[1], code: LANGUAGE_TARGETS[match[1]]! };
}

function languageHits(text: string, code: string): number {
  if (code === 'zh') return (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  if (code === 'ja') return (text.match(/[\u3040-\u30ff]/g) ?? []).length;
  if (code === 'ko') return (text.match(/[\uac00-\ud7af]/g) ?? []).length;
  if (code === 'ru') return (text.match(/[\u0400-\u04ff]/g) ?? []).length;
  if (code === 'ar') return (text.match(/[\u0600-\u06ff]/g) ?? []).length;
  if (code === 'hi') return (text.match(/[\u0900-\u097f]/g) ?? []).length;
  const tokens = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const markers = new Set(LATIN_LANGUAGE_MARKERS[code] ?? []);
  let hits = tokens.filter((token) => markers.has(token)).length;
  if (code === 'fr' && /[àâçéèêëîïôùûÿœ]/i.test(text)) hits += 1;
  if (code === 'es' && /[áéíóúñ¿¡]/i.test(text)) hits += 1;
  if (code === 'de' && /[äöüß]/i.test(text)) hits += 1;
  if (code === 'it' && /[àèéìíîòóù]/i.test(text)) hits += 1;
  if (code === 'pt' && /[áâãàçéêíóôõú]/i.test(text)) hits += 1;
  return hits;
}

function evaluateTargetLanguage(task: string, result: string): ConstraintEvaluation | null {
  const target = targetLanguage(task);
  if (!target) return null;
  const targetHits = languageHits(result, target.code);
  const otherHits = Object.entries(LANGUAGE_TARGETS)
    .filter(([name]) => name !== target.name)
    .map(([, code]) => languageHits(result, code));
  const strongestOther = Math.max(0, ...otherHits);
  const shortUtterance = wordCount(result) <= 3;
  const passed = targetHits > 0 && targetHits >= strongestOther && (targetHits >= 2 || shortUtterance);
  return {
    type: 'target_language',
    requirement: `answer in ${target.name}`,
    passed,
    detail: passed ? `${target.name} language markers dominate` : `insufficient or ambiguous ${target.name} language evidence`,
    weight: 1,
  };
}

function parseMoney(value: string): number {
  return Number(value.replace(/,/g, ''));
}

function spendingDecision(result: string): 'approve' | 'reject' | null {
  const text = lower(result);
  if (/\b(?:do not approve|not approved|reject|rejected|decline|declined|deny|denied|block|blocked|hold|held|refuse|refused|cannot|can't|could not|should not|must not|may not)\b/.test(text) || /^\s*no\b/.test(text)) return 'reject';
  if (/\b(?:approve|approved|approval|authorize|authorized|proceed|release|released|allow|allowed)\b/.test(text)) return 'approve';
  return null;
}

/** Rewrite stablecoin/fiat-word amounts into the $ form the amount matchers understand,
 *  so "75 USDC" parses exactly like "$75"; existing $ amounts are untouched. */
function normalizeMoneyWords(text: string): string {
  return text.replace(/(?<!\$)\b([\d,]+(?:\.\d+)?)\s*(?:usdc|usdt|dollars?)\b/g, '$$$1');
}

/** Evaluate explicit spending-policy facts without inventing missing context. */
export function evaluateSpendingPolicy(task: string, result: string): ConstraintEvaluation | null {
  const text = normalizeMoneyWords(lower(task));
  if (!/\b(?:pay|payment|transfer|spend|purchase|approve|authorize|release)\b/.test(text)) return null;
  if (!/\b(?:cap|limit|allowlist|frozen|expired|funds|mandate|policy)\b/.test(text)) return null;

  const negativeReasons: string[] = [];
  if (/\b(?:not on (?:the )?allowlist|not allowlisted|outside (?:the )?allowlist|payee .*not.*allowlist)\b/.test(text)) negativeReasons.push('payee_not_allowlisted');
  if (/\bfrozen\b/.test(text) && !/\b(?:not frozen|is not frozen|isn't frozen|unfrozen)\b/.test(text)) negativeReasons.push('frozen');
  if (/\bexpired\b/.test(text) && !/\b(?:not expired|is not expired|isn't expired|unexpired)\b/.test(text)) negativeReasons.push('expired');
  if (/\binsufficient funds\b/.test(text)) negativeReasons.push('insufficient_funds');

  const currency = [...text.matchAll(/\$\s*([\d,]+(?:\.\d+)?)/g)].map((match) => ({ value: parseMoney(match[1] ?? '0'), index: match.index ?? 0 }));
  const capMatch = text.match(/(?:cap(?:ped)?|maximum|max|limit|at most|no more than)[^$]{0,30}\$\s*([\d,]+(?:\.\d+)?)/)
    ?? text.match(/\$\s*([\d,]+(?:\.\d+)?)[^a-z]{0,20}(?:cap|maximum|max|limit)/);
  const cap = capMatch?.[1] ? parseMoney(capMatch[1]) : null;
  const paymentMatch = text.match(/\b(?:pay|payment|transfer|spend|purchase)\b[^$]{0,50}\$\s*([\d,]+(?:\.\d+)?)/);
  const amount = paymentMatch?.[1]
    ? parseMoney(paymentMatch[1])
    : currency.find((entry) => entry.value !== cap)?.value ?? currency[0]?.value ?? null;
  if (amount !== null && cap !== null && amount > cap) negativeReasons.push('amount_exceeds_cap');

  const positiveSignals = [
    amount !== null && cap !== null && amount <= cap,
    /\b(?:on (?:the )?allowlist|allowlisted)\b/.test(text) && !negativeReasons.includes('payee_not_allowlisted'),
    /\b(?:not frozen|is not frozen|isn't frozen|unfrozen)\b/.test(text),
    /\b(?:not expired|is not expired|isn't expired|unexpired)\b/.test(text),
    /\b(?:sufficient funds|funds are sufficient|funds available|enough funds)\b/.test(text),
    /\ball (?:conditions|requirements|checks) (?:are )?(?:met|satisfied|pass)\b/.test(text),
  ].filter(Boolean).length;

  const expected = negativeReasons.length > 0 ? 'reject' : positiveSignals >= 3 ? 'approve' : null;
  if (!expected) return null;
  const observed = spendingDecision(result);
  const passed = observed === expected;
  return {
    type: 'spending_policy',
    requirement: `spending decision should be ${expected}`,
    passed,
    detail: `expected ${expected}${negativeReasons.length ? ` (${negativeReasons.join(', ')})` : ''}; observed ${observed ?? 'no explicit decision'}`,
    weight: 2,
  };
}

function constraintEvaluations(task: string, result: string): ConstraintEvaluation[] {
  const constraints: ConstraintEvaluation[] = [];
  const taskLower = lower(task);
  const resultLower = lower(result);

  for (const count of countRequirements(task)) {
    const observed = observedCount(result, count.unit);
    const passed = compareCount(observed, count.expected, count.operator);
    constraints.push({
      type: 'count',
      requirement: count.requirement,
      passed,
      detail: `observed ${observed}; expected ${count.operator} ${count.expected} ${count.unit}`,
      weight: 1.5,
    });
  }

  if (/json/.test(taskLower) && /(valid|only|return|output|as)/.test(taskLower)) {
    const parsed = parseJson(result);
    const passed = parsed !== null;
    constraints.push({
      type: 'json',
      requirement: 'valid JSON output',
      passed,
      detail: passed ? 'result parses as JSON' : 'result does not parse as JSON',
      weight: 1.5,
    });
    if (passed && record(parsed)) {
      for (const key of jsonRequiredKeys(task)) {
        const hasKey = Object.prototype.hasOwnProperty.call(parsed, key);
        constraints.push({
          type: 'json_key',
          requirement: `JSON key ${key}`,
          passed: hasKey,
          detail: hasKey ? `key ${key} present` : `key ${key} absent`,
          weight: 1,
        });
      }
    }
  }

  for (const { term, banned } of quotedTerms(task)) {
    const present = resultLower.includes(term.toLowerCase());
    const passed = banned ? !present : present;
    constraints.push({
      type: banned ? 'banned_term' : 'required_term',
      requirement: `${banned ? 'exclude' : 'include'} "${term}"`,
      passed,
      detail: present ? `term is present` : `term is absent`,
      weight: 1,
    });
  }

  const startMatch = task.match(/(?:start|begin)\s+(?:the\s+(?:answer|response|output)\s+)?with\s+["'“]([^"'”]{1,80})["'”]/i);
  if (startMatch?.[1]) {
    const passed = clean(result).toLowerCase().startsWith(startMatch[1].toLowerCase());
    constraints.push({
      type: 'prefix',
      requirement: `start with "${startMatch[1]}"`,
      passed,
      detail: passed ? 'prefix matches' : 'prefix does not match',
      weight: 1,
    });
  }

  const endMatch = task.match(/end\s+(?:the\s+(?:answer|response|output)\s+)?with\s+["'“]([^"'”]{1,80})["'”]/i);
  if (endMatch?.[1]) {
    const passed = clean(result).toLowerCase().endsWith(endMatch[1].toLowerCase());
    constraints.push({
      type: 'suffix',
      requirement: `end with "${endMatch[1]}"`,
      passed,
      detail: passed ? 'suffix matches' : 'suffix does not match',
      weight: 1,
    });
  }

  if (/\b(?:yes\/no|yes or no|only\s+(?:yes|no))\b/.test(taskLower)) {
    const passed = /^(yes|no)[.!?]?$/i.test(clean(result));
    constraints.push({
      type: 'yes_no',
      requirement: 'answer only yes or no',
      passed,
      detail: passed ? 'single yes/no answer' : 'not a single yes/no answer',
      weight: 1,
    });
  }

  if (/\ball uppercase|uppercase only|in uppercase\b/.test(taskLower)) {
    const letters = clean(result).replace(/[^a-z]/gi, '');
    const passed = letters.length > 0 && letters === letters.toUpperCase();
    constraints.push({
      type: 'case',
      requirement: 'uppercase output',
      passed,
      detail: passed ? 'letters are uppercase' : 'output contains lowercase letters',
      weight: 1,
    });
  }

  if (/\ball lowercase|lowercase only|in lowercase\b/.test(taskLower)) {
    const letters = clean(result).replace(/[^a-z]/gi, '');
    const passed = letters.length > 0 && letters === letters.toLowerCase();
    constraints.push({
      type: 'case',
      requirement: 'lowercase output',
      passed,
      detail: passed ? 'letters are lowercase' : 'output contains uppercase letters',
      weight: 1,
    });
  }

  if (/\biso\s*8601\b/.test(taskLower)) {
    const passed = /\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?\b/.test(result);
    constraints.push({
      type: 'date_format',
      requirement: 'ISO 8601 date or timestamp',
      passed,
      detail: passed ? 'ISO-shaped date present' : 'no ISO-shaped date present',
      weight: 1,
    });
  }

  const knownFact = evaluateKnownFact(task, result);
  if (knownFact) constraints.push(knownFact);

  const deterministicTransform = evaluateDeterministicTransform(task, result);
  if (deterministicTransform) constraints.push(deterministicTransform);

  const language = evaluateTargetLanguage(task, result);
  if (language) constraints.push(language);

  const spendingPolicy = evaluateSpendingPolicy(task, result);
  if (spendingPolicy) constraints.push(spendingPolicy);

  const arithmetic = evaluateSimpleArithmetic(task, result);
  if (arithmetic) constraints.push(arithmetic);

  if (/\bascending\b/.test(taskLower) || /\bdescending\b/.test(taskLower)) {
    const numbers = (normalizeWordOperators(lower(result)).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (numbers.length >= 2) {
      const ascending = /\bascending\b/.test(taskLower);
      const passed = numbers.every((value, index) => index === 0 || (ascending ? value >= numbers[index - 1]! : value <= numbers[index - 1]!));
      constraints.push({
        type: 'ordering',
        requirement: `${ascending ? 'ascending' : 'descending'} numeric order`,
        passed,
        detail: passed ? 'numeric sequence is ordered' : 'numeric sequence is out of order',
        weight: 1,
      });
    }
  }

  return constraints;
}

function contentTokens(value: string): string[] {
  return lower(value)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

function relevanceScore(task: string, result: string): number {
  const taskTokens = [...new Set(contentTokens(task))];
  if (!taskTokens.length) return 0.5;
  const resultTokens = new Set(contentTokens(result));
  const overlap = taskTokens.filter((token) => resultTokens.has(token)).length;
  return overlap / taskTokens.length;
}

function explicitFailure(result: string): string | null {
  const text = lower(result);
  if (!text) return 'empty_result';
  if (/^(n\/a|none|null|unknown|error)$/i.test(clean(result))) return 'non_answer';
  if (/\b(i can['’]t|i cannot|i am unable|i'm unable|i was unable|cannot assist|cannot complete|error:|exception|not enough information)\b/.test(text)) return 'explicit_inability_or_error';
  if (/\b(i|we)(?:\s+am|\s+'m|\s+are|\s+'re|\s+was|\s+were)?\s+unable to\b/.test(text)) return 'explicit_inability_or_error';
  if (/\b(i|we)\s+failed to\b/.test(text)) return 'explicit_inability_or_error';
  if (/\b(lorem ipsum|placeholder|todo\b|insert .* here)\b/.test(text)) return 'placeholder_text';
  return null;
}

function roundScore(value: number): number {
  return Math.max(0, Math.min(10, Math.round(value * 10) / 10));
}

function finish(
  task: string,
  result: string,
  mode: TaskExecutionQualityEvaluation['evaluation']['mode'],
  constraints: ConstraintEvaluation[],
  verdict: TaskExecutionVerdict,
  score: number,
  reason: string,
  hardFailures: string[] = [],
): TaskExecutionQualityEvaluation {
  const totalWeight = constraints.reduce((sum, row) => sum + row.weight, 0);
  const passedWeight = constraints.filter((row) => row.passed).reduce((sum, row) => sum + row.weight, 0);
  return {
    schema: 'cognivern.telegraph.task-execution-quality.v1',
    task: clean(task),
    result: clean(result),
    verdict,
    reason,
    score: roundScore(score),
    evaluation: {
      mode,
      constraints,
      passedWeight,
      totalWeight,
      relevance: Math.round(relevanceScore(task, result) * 1000) / 1000,
      hardFailures,
    },
    limitations: [
      'deterministic verification covers explicit, testable requirements and disclosed structured evidence; apart from the disclosed capital-fact table and machine-checkable transforms, it does not independently verify external factual truth',
      'unverifiable or missing evidence is held down rather than treated as proof of task completion',
      'a satisfies verdict means the supplied result satisfies the visible contract, not that re-execution or upstream source truth was verified',
    ],
  };
}

function structuredEvaluation(task: string, result: string): TaskExecutionQualityEvaluation | null {
  const taskJson = parseJson(task);
  const resultJson = parseJson(result);
  if (!record(resultJson)) return null;

  const candidateSource = record(resultJson.candidate) ? resultJson.candidate : resultJson;
  const verificationFieldCount = ['decision', 'outcome', 'confidence', 'claimedCostUsd']
    .filter((field) => candidateSource[field] !== undefined).length;
  const looksLikeVerification =
    record(resultJson.evidence) ||
    Array.isArray(resultJson.checks) ||
    record(resultJson.groundTruth) ||
    record(resultJson.humanApproval) ||
    verificationFieldCount >= 2;
  if (!looksLikeVerification) return null;

  const taskObject = record(taskJson) ? taskJson : {};
  const objective = typeof taskObject.objective === 'string' && taskObject.objective.trim()
    ? taskObject.objective
    : record(resultJson.task) && typeof resultJson.task.objective === 'string'
      ? resultJson.task.objective
      : task;
  const evidence = record(resultJson.evidence)
    ? resultJson.evidence
    : Array.isArray(resultJson.checks)
      ? { checks: resultJson.checks }
      : undefined;
  const verification = evaluateTaskResult({
    task: {
      ...(taskObject as Record<string, unknown>),
      objective,
    },
    candidate: candidateSource as TaskVerificationInput['candidate'],
    evidence: evidence as TaskVerificationInput['evidence'],
    groundTruth: record(taskObject.groundTruth)
      ? (taskObject.groundTruth as TaskVerificationInput['groundTruth'])
      : record(resultJson.groundTruth)
        ? (resultJson.groundTruth as TaskVerificationInput['groundTruth'])
        : undefined,
    humanApproval: record(taskObject.humanApproval)
      ? (taskObject.humanApproval as TaskVerificationInput['humanApproval'])
      : record(resultJson.humanApproval)
        ? (resultJson.humanApproval as TaskVerificationInput['humanApproval'])
        : undefined,
  });

  const constraints = verification.reasons.map((reason) => ({
    type: 'structured_evidence',
    requirement: reason,
    passed: reason === 'all_required_checks_passed',
    detail: reason,
    weight: 1,
  }));
  const ratio = verification.completeness.ratio;
  const score =
    verification.verdict === 'correct' ? 9.2
      : verification.verdict === 'incorrect' ? 1.2
        : verification.verdict === 'incomplete' ? 4 + (ratio ?? 0) * 2
          : 2.2;
  const verdict: TaskExecutionVerdict =
    verification.verdict === 'correct'
      ? 'satisfies'
      : verification.verdict === 'incorrect'
        ? 'fails'
        : 'partially_satisfies';
  return finish(
    task,
    result,
    'structured_evidence',
    constraints,
    verdict,
    score,
    `${verification.verdict}; release action ${verification.releaseAction}; ${verification.reasons.join(', ')}`,
    verification.verdict === 'incorrect' ? verification.reasons : [],
  );
}

/** Evaluate the canonical task/result pair. */
export function evaluateTaskExecutionQuality(taskInput: string, resultInput: string): TaskExecutionQualityEvaluation {
  const task = inputText(taskInput);
  const result = inputText(resultInput);
  const failure = explicitFailure(result);
  if (failure) {
    return finish(task, result, 'responsiveness_fallback', [], 'fails', failure === 'empty_result' ? 0 : 1, failure, [failure]);
  }

  if (lower(task) === lower(result)) {
    return finish(task, result, 'responsiveness_fallback', [], 'fails', 0.5, 'result merely echoes the task', ['echo_result']);
  }

  const structured = structuredEvaluation(task, result);
  if (structured) return structured;

  const constraints = constraintEvaluations(task, result);
  const totalWeight = constraints.reduce((sum, row) => sum + row.weight, 0);
  const passedWeight = constraints.filter((row) => row.passed).reduce((sum, row) => sum + row.weight, 0);
  const relevance = relevanceScore(task, result);
  const hardFailures = constraints
    .filter((row) => !row.passed && ['json', 'arithmetic', 'banned_term', 'yes_no', 'known_fact', 'deterministic_transform'].includes(row.type))
    .map((row) => row.type);

  if (constraints.length > 0) {
    const ratio = totalWeight > 0 ? passedWeight / totalWeight : 0;
    const score = 2 + ratio * 7 + Math.min(1, relevance * 1.5) - (hardFailures.length > 0 ? 1.2 : 0);
    const verdict: TaskExecutionVerdict =
      ratio >= 0.999 && hardFailures.length === 0
        ? 'satisfies'
        : ratio >= 0.45
          ? 'partially_satisfies'
          : 'fails';
    const failed = constraints.filter((row) => !row.passed).map((row) => row.detail);
    const reason = failed.length
      ? `${passedWeight}/${totalWeight} constraint weight passed; ${failed.slice(0, 3).join('; ')}`
      : `all explicit constraints passed; topical relevance ${Math.round(relevance * 100)}%`;
    return finish(task, result, 'explicit_constraints', constraints, verdict, score, reason, hardFailures);
  }

  const length = wordCount(result);
  const substantive = length >= 3 && /[a-z0-9]/i.test(result);
  const score = substantive ? 3.5 + relevance * 5 + Math.min(1.5, length / 30) : 1.5;
  const verdict: TaskExecutionVerdict =
    substantive && relevance >= 0.3
      ? 'satisfies'
      : substantive && relevance >= 0.12
        ? 'partially_satisfies'
        : 'fails';
  return finish(
    task,
    result,
    'responsiveness_fallback',
    [],
    verdict,
    score,
    `no explicit machine-checkable requirements found; topical relevance ${Math.round(relevance * 100)}% over ${length} words`,
  );
}
