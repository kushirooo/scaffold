const WHITESPACE_CONTROLS = /[\t\n\r\v\f\u0085\u2028\u2029]/g;
// Control characters (Cc) and invisible format characters (Cf: zero-width,
// bidirectional overrides) that can hide or reorder instructions.
const CONTROL_AND_FORMAT = /[\p{Cc}\p{Cf}]/gu;

/**
 * Cleans user-written text before it goes into the data block (G6): control
 * characters are removed, whitespace is collapsed, the result is trimmed and
 * cut to `max` characters with an ellipsis. The result is always one line.
 */
export function sanitizeText(value: unknown, max: number): string {
  if (typeof value !== 'string') {
    return '';
  }

  // Cap the work on a huge input first. Four code units per allowed character
  // leaves room for the whitespace and control characters that get removed.
  let input = value.slice(0, max * 4);
  if (/[\uD800-\uDBFF]$/.test(input)) {
    // Do not keep half of a surrogate pair at the cut.
    input = input.slice(0, -1);
  }

  const cleaned = input
    .replace(WHITESPACE_CONTROLS, ' ')
    .replace(CONTROL_AND_FORMAT, '')
    .replace(/\s+/gu, ' ')
    .trim();

  // Count code points, so a cut never splits a surrogate pair.
  const points = Array.from(cleaned);
  if (points.length <= max) {
    return cleaned;
  }

  return `${points
    .slice(0, Math.max(0, max - 1))
    .join('')
    .trimEnd()}…`;
}

/**
 * A title written as a quoted name, for example `"Pour slab"`. Quotes inside
 * the title become apostrophes, so the title cannot close the quote early.
 */
export function quoteTitle(title: unknown, max = 120): string {
  const clean = sanitizeText(title, max).replace(/["“”]/gu, "'");
  return `"${clean}"`;
}
