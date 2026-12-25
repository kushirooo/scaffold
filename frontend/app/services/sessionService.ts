import type { SessionStatus } from '@/types/session';

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'
).replace(/\/+$/, '');

interface ApiEnvelope<T> {
  data: T;
  message?: string;
}

export class SessionExpiredError extends Error {
  constructor(message = 'Your session has expired. Sign in again.') {
    super(message);
    this.name = 'SessionExpiredError';
  }
}

async function sessionRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<ApiEnvelope<T>> {
  const headers = new Headers(options.headers);
  const method = (options.method ?? 'GET').toUpperCase();

  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('X-MARS-CSRF', '1');
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });

  if (res.status === 401) {
    let code: string | undefined;
    let message = 'Your session has expired. Sign in again.';
    try {
      const errBody = await res.json();
      code = errBody?.code;
      if (errBody?.message) message = String(errBody.message);
    } catch {
      // ignore non-JSON body
    }
    if (code === 'SESSION_EXPIRED') {
      throw new SessionExpiredError(message);
    }
    throw new Error(message);
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.message) message = String(errBody.message);
    } catch {
      // ignore non-JSON body
    }
    throw new Error(message);
  }

  return res.json() as Promise<ApiEnvelope<T>>;
}

export async function getSessionStatus(): Promise<SessionStatus> {
  const res = await sessionRequest<SessionStatus>('/auth/session', {
    method: 'GET',
  });
  return res.data;
}

export async function extendSession(): Promise<{
  data: SessionStatus;
  message: string;
}> {
  const res = await sessionRequest<SessionStatus>('/auth/session/extend', {
    method: 'POST',
  });
  return {
    data: res.data,
    message: res.message ?? 'Session extended.',
  };
}

export async function logoutSession(): Promise<void> {
  await fetch(`${API_BASE_URL}/auth/logout`, {
    method: 'POST',
    headers: { 'X-MARS-CSRF': '1' },
    credentials: 'include',
    cache: 'no-store',
  });
}