import {
  API_BASE_URL,
  apiErrorFromResponse,
  apiNetworkError,
} from '@/lib/api';

export interface AttachmentBlob {
  blob: Blob;
  mimeType: string;
}

async function requestAttachmentBlob(
  baseUrl: string,
  fetcher: typeof fetch,
  attachmentId: string,
): Promise<AttachmentBlob> {
  const id = typeof attachmentId === 'string' ? attachmentId.trim() : '';
  if (!id) throw new Error('Attachment ID is required.');

  let response: Response;
  try {
    response = await fetcher(
      `${baseUrl.replace(/\/+$/, '')}/attachments/${encodeURIComponent(id)}`,
      {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      },
    );
  } catch {
    throw apiNetworkError();
  }

  if (!response.ok) throw await apiErrorFromResponse(response);

  let blob: Blob;
  try {
    blob = await response.blob();
  } catch {
    throw apiNetworkError();
  }
  const mimeType =
    response.headers.get('Content-Type') || blob.type || 'application/octet-stream';
  return { blob, mimeType };
}

/** Build the Blob-returning attachment helper used by US12. */
export function createAttachmentFetcher(
  baseUrl: string,
  fetcher: typeof fetch,
): (attachmentId: string) => Promise<Blob>;
export function createAttachmentFetcher(
  baseUrl: string,
  fetcher: typeof fetch,
  includeMimeType: true,
): (attachmentId: string) => Promise<AttachmentBlob>;
export function createAttachmentFetcher(
  baseUrl: string,
  fetcher: typeof fetch,
  includeMimeType = false,
): (attachmentId: string) => Promise<Blob | AttachmentBlob> {
  return async (attachmentId: string): Promise<Blob | AttachmentBlob> => {
    const result = await requestAttachmentBlob(baseUrl, fetcher, attachmentId);
    return includeMimeType ? result : result.blob;
  };
}

/** Download protected attachment bytes for citations and policy image previews. */
export const fetchAttachment = createAttachmentFetcher(API_BASE_URL, fetch);

/**
 * US08 receipt adapter. Receipt filenames remain sourced from attachment
 * metadata; this preserves its existing `{ blob, mimeType }` call shape.
 */
export const fetchAttachmentBlob = createAttachmentFetcher(API_BASE_URL, fetch, true);
