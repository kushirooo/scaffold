import type { AttachmentKind, ReadStatus } from '../generated/prisma/client.js';

/** Largest accepted file: 5 MB (Sprint 3 contract 9.3). */
export const MAX_ATTACHMENT_BYTES = 5_242_880;

/** Upload error messages (Sprint 3 contract 17.2), defined once. */
export const FILE_REQUIRED_MESSAGE = 'Choose a file to upload.';
export const FILE_TOO_LARGE_MESSAGE = 'The file must be 5 MB or smaller.';
export const INVALID_FILE_TYPE_MESSAGES: Record<AttachmentKind, string> = {
  RECEIPT: 'Upload a JPEG, PNG, WebP or PDF file.',
  POLICY_IMAGE: 'Upload a JPEG, PNG or WebP image.',
  GALLERY_IMAGE: 'Upload a JPEG, PNG or WebP image.',
  IMPACT_REPORT: 'Upload a JPEG, PNG, WebP or PDF file.',
};
/** A second file, or a field not named `file`. */
export const UPLOAD_SHAPE_MESSAGE =
  'Upload exactly one file in the field "file".';

/**
 * The part of a multer file that this module uses. Defined here because the
 * project does not install `@types/multer`.
 */
export interface UploadedFile {
  originalname: string;
  /** What the browser claimed. Never trusted or stored. */
  mimetype: string;
  size: number;
  buffer: Buffer<ArrayBuffer>;
}

/** Contract 16.3. The extracted text and the bytes are never returned. */
export interface AttachmentMeta {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  readStatus: ReadStatus;
}

/** An attachment row without its bytes. */
export interface AttachmentRecord {
  id: string;
  kind: AttachmentKind;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  caption: string | null;
  uploadedBy: string;
  uploadedByName: string;
  readStatus: ReadStatus;
  readAt: Date | null;
  createdAt: Date;
}

/** An attachment row with its bytes, for downloads and readers. */
export interface AttachmentContent extends AttachmentRecord {
  data: Buffer;
}
