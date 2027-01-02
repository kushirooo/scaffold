import { apiRequest } from '@/lib/api';
import { SESSION_LOGOUT_EVENT } from '@/lib/session';
import type { CurrentUser, LoginResponse } from '@/types/auth';

export async function login(email: string, password: string, rememberMe = false): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim(), password, rememberMe }),
  });
}

export async function logout(): Promise<void> {
  await apiRequest<void>('/auth/logout', {
    method: 'POST',
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SESSION_LOGOUT_EVENT));
  }
}

export async function getMe(): Promise<CurrentUser> {
  const result = await apiRequest<{ user: CurrentUser }>('/auth/me');
  return result.user;
}
