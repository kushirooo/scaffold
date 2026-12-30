const WHITESPACE_CONTROLS = /[\t\n\r\v\f\u0085\u2028\u2029]/g;
// Control characters (Cc) and invisible format characters (Cf: zero-width,
// bidirectional overrides) that can hide or reorder instructions.
const CONTROL_AND_FORMAT = /[\p{Cc}\p{Cf}]/gu;

const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
const UUID_PATTERN = /\b[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b/gi;
const MY_NRIC_PATTERN = /\b\d{6}-\d{2}-\d{4}\b/g;
const MY_PHONE_PATTERN =
  /(?<!\d)(?:\+?60[\s-]?1\d[\s-]?\d{3,4}[\s-]?\d{4}|01\d[\s-]?\d{3,4}[\s-]?\d{4})(?!\d)/g;

/**
 * Redacts common PII (emails, UUIDs, Malaysian NRICs, and Malaysian mobile
 * numbers) before user-written text is sent to the AI provider.
 */
export function redactPii(value: string): string {
  return value
    .replace(EMAIL_PATTERN, '[email]')
    .replace(UUID_PATTERN, '[id]')
    .replace(MY_NRIC_PATTERN, '[nric]')
    .replace(MY_PHONE_PATTERN, '[phone]');
}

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
