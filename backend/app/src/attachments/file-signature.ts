import type { AttachmentKind } from '../generated/prisma/client.js';

export const JPEG_MIME = 'image/jpeg';
export const PNG_MIME = 'image/png';
export const WEBP_MIME = 'image/webp';
export const PDF_MIME = 'application/pdf';

export type DetectedMimeType =
  typeof JPEG_MIME | typeof PNG_MIME | typeof WEBP_MIME | typeof PDF_MIME;

/** Allowed detected types per kind (Sprint 3 contract 9.3). */
export const ALLOWED_MIME_TYPES: Record<
  AttachmentKind,
  readonly DetectedMimeType[]
> = {
  RECEIPT: [JPEG_MIME, PNG_MIME, WEBP_MIME, PDF_MIME],
  POLICY_IMAGE: [JPEG_MIME, PNG_MIME, WEBP_MIME],
  GALLERY_IMAGE: [JPEG_MIME, PNG_MIME, WEBP_MIME],
  IMPACT_REPORT: [JPEG_MIME, PNG_MIME, WEBP_MIME, PDF_MIME],
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

function startsWith(
  buffer: Uint8Array,
  signature: readonly number[],
  offset = 0,
): boolean {
  if (buffer.length < offset + signature.length) {
    return false;
  }
  return signature.every((byte, index) => buffer[offset + index] === byte);
}

/**
 * Detect the file type from its first bytes. The file name and the browser's
 * MIME type are never used. Returns null for anything that is not a JPEG, PNG,
 * WebP or PDF.
 */
export function detectMimeType(buffer: Uint8Array): DetectedMimeType | null {
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) {
    return JPEG_MIME;
  }
  if (startsWith(buffer, PNG_SIGNATURE)) {
    return PNG_MIME;
  }
  // RIFF, 4 size bytes, then WEBP.
  if (startsWith(buffer, RIFF) && startsWith(buffer, WEBP, 8)) {
    return WEBP_MIME;
  }
  if (startsWith(buffer, PDF_SIGNATURE)) {
    return PDF_MIME;
  }
  return null;
}

export function isAllowedMimeType(
  kind: AttachmentKind,
  mimeType: string | null,
): mimeType is DetectedMimeType {
  return (
    mimeType !== null &&
    (ALLOWED_MIME_TYPES[kind] as readonly string[]).includes(mimeType)
  );
}
