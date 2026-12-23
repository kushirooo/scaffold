/** Fact types a Worker must never see (G2, G13). */
export const WORKER_FORBIDDEN_FACT_TYPES: readonly string[] = [
  'BUDGET',
  'EXPENSE',
  'RECEIPT',
];

/** "RM 50", "rm50", "MYR 50", "RM: 50", "RM -50". */
const CURRENCY_BEFORE_NUMBER = /\b(?:RM|MYR)\s*[:.]?\s*-?\d/iu;
/** "50 ringgit", "1,200.50 Ringgit". */
const NUMBER_BEFORE_RINGGIT = /\d[\d,.]*\s*ringgit/iu;
const INVISIBLE = /\p{Cf}/gu;

/**
 * Check 7 of Sprint 3 §5.4, the second line of defence for a Worker's answer:
 * true when the text has an RM or MYR amount, or an amount in "ringgit", or
 * cites a BUDGET, EXPENSE or RECEIPT fact. A Worker's facts never hold those
 * types. The text is NFKC-normalised and stripped of invisible characters
 * first, so "ＲＭ５０" and "RM\u200b50" are caught.
 */
export function workerLeak(
  text: string,
  citedTypes: Iterable<string>,
): boolean {
  const clean = text.normalize('NFKC').replace(INVISIBLE, '');
  if (CURRENCY_BEFORE_NUMBER.test(clean) || NUMBER_BEFORE_RINGGIT.test(clean)) {
    return true;
  }
  for (const type of citedTypes) {
    if (WORKER_FORBIDDEN_FACT_TYPES.includes(type)) {
      return true;
    }
  }
  return false;
}
