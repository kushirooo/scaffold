import { API_BASE_URL, ApiError } from '../lib/api.ts';

async function attachmentError(response: Response): Promise<ApiError> {
  const text = await response.text().catch(() => '');
  let message = `Attachment request failed (${response.status}).`;
  try {
    const payload: unknown = JSON.parse(text);
    if (payload && typeof payload === 'object' && 'message' in payload) {
      const apiMessage = (payload as { message?: unknown }).message;
      if (typeof apiMessage === 'string' && apiMessage.trim()) message = apiMessage;
      else if (Array.isArray(apiMessage)) {
        const details = apiMessage.filter((item): item is string => typeof item === 'string');
        if (details.length) message = details.join(' ');
      }
    }
  } catch {
    if (text.trim() && text.length <= 300 && !text.includes('<')) message = text.trim();
  }
  return new ApiError(message, response.status);
}

/** Download an attachment's raw bytes with the same cookie session as apiRequest. */
export function createAttachmentFetcher(
  baseUrl: string,
  fetcher: typeof fetch,
): (attachmentId: string) => Promise<Blob> {
  return async (attachmentId: string): Promise<Blob> => {
    const id = attachmentId.trim();
    if (!id) throw new Error('Attachment ID is required.');

    let response: Response;
    try {
      response = await fetcher(`${baseUrl.replace(/\/+$/, '')}/attachments/${encodeURIComponent(id)}`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
    } catch {
      throw new ApiError(
        'Unable to connect to the server. Please check that the backend is running and try again.',
        0,
        'NETWORK_ERROR',
      );
    }

    if (!response.ok) throw await attachmentError(response);
    return response.blob();
  };
}

export const fetchAttachment = createAttachmentFetcher(API_BASE_URL, fetch);

