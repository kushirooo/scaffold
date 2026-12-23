const SENTENCE_END = /[.!?]/;

/**
 * Cuts `text` to at most `maxChars`, after the last full sentence that fits
 * (check 6). With no full sentence in range it cuts at a word boundary and
 * adds "…".
 */
export function cutToSentence(text: string, maxChars: number): string {
  const clean = text.trim();
  if (clean.length <= maxChars) {
    return clean;
  }

  // A sentence end is a mark followed by a space or the end of the full text.
  // Checking the full text stops "4." of "4.5 million" counting as an end.
  for (
    let index = Math.min(maxChars, clean.length) - 1;
    index > 0;
    index -= 1
  ) {
    const next = clean[index + 1];
    if (
      SENTENCE_END.test(clean[index] ?? '') &&
      (next === undefined || /\s/.test(next))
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
