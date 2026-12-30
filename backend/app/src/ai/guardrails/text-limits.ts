const SENTENCE_END = /[.!?]/;
const ABBREVIATION_END =
  /(?:^|[\s(])(?:mr|mrs|ms|dr|no|st|ltd|sdn|bhd|e\.g|i\.e|vs)$/;

function isAbbreviation(text: string, dotIndex: number): boolean {
  if (text[dotIndex] !== '.') {
    return false;
  }
  const before = text.slice(Math.max(0, dotIndex - 8), dotIndex).toLowerCase();
  return ABBREVIATION_END.test(before);
}

/**
 * Cuts `text` to at most `maxChars`, after the last full sentence or complete
 * bullet/paragraph line that fits (check 6). Abbreviations such as "Mr." or
 * "Sdn." are not treated as sentence endings. With no boundary in range it cuts
 * at a word boundary and adds "…".
 */
export function cutToSentence(text: string, maxChars: number): string {
  const clean = text.trim();
  if (clean.length <= maxChars) {
    return clean;
  }

  // A sentence end is a mark followed by a space or the end of the full text.
  // Checking the full text stops "4." of "4.5 million" counting as an end.
  // A newline also ends a complete line/bullet item.
  for (
    let index = Math.min(maxChars, clean.length) - 1;
    index > 0;
    index -= 1
  ) {
    const ch = clean[index] ?? '';
    if (ch === '\n') {
      const candidate = clean.slice(0, index).trimEnd();
      if (candidate.length > 0 && !candidate.endsWith(':')) {
        return candidate;
      }
      continue;
    }
    const next = clean[index + 1];
    if (
      SENTENCE_END.test(ch) &&
      (next === undefined || /\s/.test(next)) &&
      !isAbbreviation(clean, index)
    ) {
      return clean.slice(0, index + 1);
    }
  }

  const room = Math.max(0, maxChars - 1);
  const slice = clean.slice(0, room);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > 0 ? slice.slice(0, lastSpace) : slice;
  return `${cut.trimEnd()}…`;
}

/** Cuts to `maxWords` words, after the last full sentence that fits. */
export function limitWords(text: string, maxWords: number): string {
  const clean = text.trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) {
    return clean;
  }

  // Character index where the last allowed word ends.
  let end = 0;
  let counted = 0;
  for (const match of clean.matchAll(/\S+/g)) {
    counted += 1;
    end = (match.index ?? 0) + match[0].length;
    if (counted === maxWords) break;
  }

  return cutToSentence(clean, end);
}
