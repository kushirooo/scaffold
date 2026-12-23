export const MAX_FILE_NAME_LENGTH = 120;
const FALLBACK_FILE_NAME = 'file';

/**
 * Clean an uploaded file name (Sprint 3 contract 9.3): drop path parts (both
 * `/` and `\`) and control characters, trim, cap at 120 characters, and fall
 * back to `file` when nothing is left.
 */
export function sanitiseFileName(original: string | undefined | null): string {
  const lastPart = (original ?? '').split(/[\\/]/).pop() ?? '';
  const cleaned = Array.from(lastPart.replace(/\p{Cc}/gu, ''))
    .join('')
    .trim();
  const capped = Array.from(cleaned)
    .slice(0, MAX_FILE_NAME_LENGTH)
    .join('')
    .trim();
  // A name made only of dots stands for a directory, not a file.
  if (capped === '' || /^\.+$/.test(capped)) {
    return FALLBACK_FILE_NAME;
  }
  return capped;
}

function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * `Content-Disposition` for an inline download (Sprint 3 contract 9.2):
 * `inline; filename="<ASCII name>"; filename*=UTF-8''<encoded name>`.
 */
export function buildContentDisposition(fileName: string): string {
  const ascii =
    fileName
      .replace(/[^\x20-\x7e]/g, '_')
      .replace(/["\\]/g, '_')
      .replace(/%/g, '_') || FALLBACK_FILE_NAME;
  return `inline; filename="${ascii}"; filename*=UTF-8''${encodeRfc5987(fileName)}`;
}
