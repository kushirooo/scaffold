import { apiRequest } from '../lib/api.ts';
import type { ApiMutationResponse, ApiReadResponse } from '../types/task';
import type {
  Announcement,
  AnnouncementInput,
  EmailDelivery,
  EmailPreferenceChanges,
  EmailPreferences,
  EmailStatus,
  UnsubscribeCheck,
  UnsubscribeResult,
} from '../types/email-notifications';

export async function fetchEmailPreferences() {
  const { data } = await apiRequest<ApiReadResponse<EmailPreferences>>('/me/email-preferences');
  return data;
}

export function saveEmailPreferences(changes: EmailPreferenceChanges) {
  return apiRequest<ApiMutationResponse<EmailPreferences>>('/me/email-preferences', {
    method: 'PATCH',
    body: JSON.stringify(changes),
  });
}

// The signed token is opaque to the client. Opening the link must never change preferences.
export async function checkUnsubscribeLink(token: string) {
  const { data } = await apiRequest<ApiReadResponse<UnsubscribeCheck>>(
    `/email-preferences/unsubscribe?token=${encodeURIComponent(token)}`,
    { referrerPolicy: 'no-referrer' },
  );
  return data;
}

export function unsubscribe(token: string, all: boolean) {
  return apiRequest<ApiMutationResponse<UnsubscribeResult>>('/email-preferences/unsubscribe', {
    method: 'POST',
    body: JSON.stringify({ token, all }),
    referrerPolicy: 'no-referrer',
  });
}

export async function fetchAnnouncements() {
  const { data } = await apiRequest<ApiReadResponse<Announcement[]>>('/announcements');
  return data;
}

export function sendAnnouncement(input: AnnouncementInput) {
  return apiRequest<ApiMutationResponse<Announcement>>('/announcements', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function fetchEmailDeliveries(status: EmailStatus = 'FAILED') {
  const { data } = await apiRequest<ApiReadResponse<EmailDelivery[]>>(
    `/email-deliveries?status=${status}`,
  );
  return data;
}

export function retryEmailDelivery(id: string) {
  return apiRequest<ApiMutationResponse<EmailDelivery>>(
    `/email-deliveries/${encodeURIComponent(id)}/retry`,
    { method: 'POST' },
  );
}
