/**
 * An optional minus sign, then digits with optional thousands separators and
 * decimals. The sign counts only when no letter or digit comes right before it,
 * so the dashes of "2026-12-01" and "3-5" are not minus signs. A comma only
 * counts as a separator when exactly three digits follow it, so "1,2,3" is
 * three numbers and "4,250" is one.
 */
const NUMBER_PATTERN =
  /((?<![\w.])[-\u2212])?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)/gu;
/** Fact IDs such as "F12" are not numbers the model made up. */
const FACT_ID_PATTERN = /\bF\d+\b/g;

/**
 * Brings a number to one form: no thousands separators, no leading zeros, no
 * trailing decimal zeros, and a "-" only on a non-zero value. "4,250.00" and
 * "4250" both become "4250"; "-4,250" stays different from "4,250".
 */
function normaliseNumber(sign: string | undefined, raw: string): string {
  const [integerPart = '', decimalPart = ''] = raw.replace(/,/g, '').split('.');
  const integer = integerPart.replace(/^0+(?=\d)/, '') || '0';
  const decimal = decimalPart.replace(/0+$/, '');
  const value = decimal ? `${integer}.${decimal}` : integer;
  return sign && value !== '0' ? `-${value}` : value;
}

/**
 * Every number in `text`, normalised. `RM` and `%` fall away by themselves.
 * The text is NFKC-normalised first, so full-width digits ("４２５０") count as
 * the digits they look like.
 */
export function extractNumbers(text: string): string[] {
  const clean = text.normalize('NFKC').replace(FACT_ID_PATTERN, ' ');
  return Array.from(clean.matchAll(NUMBER_PATTERN), (match) =>
    normaliseNumber(match[1], match[2] ?? ''),
  );
}

/**
 * Check 3 of Sprint 3 §5.4: every number in `text` must appear in the text of
 * the facts it cites. "RM 4,250" matches "RM 4,250.00", and "1 December"
 * matches "2026-12-01" because the day, month and year of a date are numbers
 * of the fact. Numbers written as words are not checked.
 */
export function numbersSupported(
  text: string,
  citedFactTexts: readonly string[],
): boolean {
  const allowed = new Set(
    citedFactTexts.flatMap((fact) => extractNumbers(fact)),
  );
  return extractNumbers(text).every((number) => allowed.has(number));
}
