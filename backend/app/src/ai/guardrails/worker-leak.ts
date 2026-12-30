import { extractNumbers } from './numbers.js';

/** Fact types a Worker must never see (G2, G13). */
export const WORKER_FORBIDDEN_FACT_TYPES: readonly string[] = [
  'BUDGET',
  'EXPENSE',
  'RECEIPT',
];

const NUMBER_WORDS =
  '(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)';

/** "RM 50", "rm50", "MYR 50", "RM: 50", "RM -50", "RM 5k", "USD 50", "SGD 50". */
const CURRENCY_PREFIX_NUMBER =
  /\b(?:RM|MYR|USD|SGD)\s*[:.]?\s*-?\d[\d,.]*(?:\s*[kmb]\b)?/giu;
/** "$50", "$ 5,000", "$5k". */
const DOLLAR_PREFIX_NUMBER = /\$\s*-?\d[\d,.]*(?:\s*[kmb]\b)?/giu;
/** "50 ringgit", "1,200.50 Ringgit", "12k ringgit", "500 MYR", "500 RM". */
const NUMBER_BEFORE_CURRENCY =
  /\b-?\d[\d,.]*\s*[kmb]?\s*(?:ringgit|RM|MYR|USD|SGD)\b/giu;
/** "RM five hundred", "MYR ten thousand". */
const CURRENCY_PREFIX_WORD = new RegExp(
  `\\b(?:RM|MYR|USD|SGD)\\s*[:.]?\\s*${NUMBER_WORDS}(?:[\\s-]+${NUMBER_WORDS})*\\b`,
  'giu',
);
/** "five thousand ringgit", "fifty MYR". */
const WORD_BEFORE_CURRENCY = new RegExp(
  `\\b${NUMBER_WORDS}(?:[\\s-]+${NUMBER_WORDS})*\\s+(?:ringgit|RM|MYR|USD|SGD)\\b`,
  'giu',
);
const SCALE_SUFFIX = /\d[\d,.]*\s*([kmb])(?:\s*(?:ringgit|RM|MYR|USD|SGD))?\b/i;
const INVISIBLE = /\p{Cf}/gu;

function normalizeClean(text: string): string {
  return text.normalize('NFKC').replace(INVISIBLE, '');
}

function numericCurrencyKey(raw: string): string {
  const num = extractNumbers(raw)[0] ?? raw.trim().toLowerCase();
  const scaleMatch = SCALE_SUFFIX.exec(raw);
  const scale = scaleMatch?.[1]?.toLowerCase() ?? '';
  return `${num}${scale}`;
}

function wordCurrencyKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(?:ringgit|rm|myr|usd|sgd)\b/g, '')
    .replace(/[:.\s-]+/g, ' ')
    .trim();
}

function extractNumericCurrencyKeys(clean: string): string[] {
  const matches = [
    ...(clean.match(CURRENCY_PREFIX_NUMBER) ?? []),
    ...(clean.match(DOLLAR_PREFIX_NUMBER) ?? []),
    ...(clean.match(NUMBER_BEFORE_CURRENCY) ?? []),
  ];
  return matches.map(numericCurrencyKey);
}

function extractWordCurrencyKeys(clean: string): string[] {
  const matches = [
    ...(clean.match(CURRENCY_PREFIX_WORD) ?? []),
    ...(clean.match(WORD_BEFORE_CURRENCY) ?? []),
  ];
  return matches.map(wordCurrencyKey).filter(Boolean);
}

/**
 * Check 7 of Sprint 3 §5.4, the second line of defence for a Worker's answer:
 * true when the text cites a BUDGET, EXPENSE or RECEIPT fact, or has a
 * currency amount (RM, MYR, USD, SGD, $, ringgit — prefix, suffix, scale or
 * English number words). When `allowedPolicyTexts` are supplied (from
 * published policies the Worker is allowed to read), exact currency amounts
 * that appear in those cited policy texts are allowed through.
 *
 * The text is NFKC-normalised and stripped of invisible characters first, so
 * "ＲＭ５０" and "RM\u200b50" are caught.
 */
export function workerLeak(
  text: string,
  citedTypes: Iterable<string>,
  allowedPolicyTexts?: readonly string[],
): boolean {
  for (const type of citedTypes) {
    if (WORKER_FORBIDDEN_FACT_TYPES.includes(type)) {
      return true;
    }
  }

  const clean = normalizeClean(text);
  const numericKeys = extractNumericCurrencyKeys(clean);
  const wordKeys = extractWordCurrencyKeys(clean);
  if (numericKeys.length === 0 && wordKeys.length === 0) {
    return false;
  }

  if (!allowedPolicyTexts || allowedPolicyTexts.length === 0) {
    return true;
  }

  const allowedNumeric = new Set<string>();
  const allowedWords = new Set<string>();
  for (const policyText of allowedPolicyTexts) {
    const cleanPolicy = normalizeClean(policyText);
    for (const key of extractNumericCurrencyKeys(cleanPolicy)) {
      allowedNumeric.add(key);
    }
    for (const key of extractWordCurrencyKeys(cleanPolicy)) {
      allowedWords.add(key);
    }
  }

  return (
    numericKeys.some((key) => !allowedNumeric.has(key)) ||
    wordKeys.some((key) => !allowedWords.has(key))
  );
}
