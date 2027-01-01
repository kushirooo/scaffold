import { apiRequest } from '@/lib/api';
import type { SessionStatus } from '@/types/session';

export async function getSessionStatus(signal?: AbortSignal): Promise<SessionStatus> {
  const { data } = await apiRequest<{ data: SessionStatus }>('/auth/session', { signal });
  return data;
}

export async function extendSession(signal?: AbortSignal): Promise<SessionStatus> {
  const { data } = await apiRequest<{ data: SessionStatus }>('/auth/session/extend', {
    method: 'POST',
    signal,
  });
  return data;
}
