/** Contract 14.2: the size of `matchedText`, about 160 characters. */
export const MATCHED_TEXT_LENGTH = 160;

const flatten = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * About 160 characters of `text` centred on the first match of `search`
 * (ignoring case). A cut end gets an ellipsis. With no match, the start.
 */
export function matchedText(text: string, search: string): string {
  if (text.length <= MATCHED_TEXT_LENGTH) return flatten(text);
  const at = text.toLowerCase().indexOf(search.toLowerCase());
  const centre = at < 0 ? 0 : at + Math.floor(search.length / 2);
  const end = Math.min(
    text.length,
    Math.max(0, centre - MATCHED_TEXT_LENGTH / 2) + MATCHED_TEXT_LENGTH,
  );
  const start = Math.max(0, end - MATCHED_TEXT_LENGTH);
  return `${start > 0 ? '…' : ''}${flatten(text.slice(start, end))}${end < text.length ? '…' : ''}`;
}
