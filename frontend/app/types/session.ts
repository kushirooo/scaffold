export interface SessionStatus {
  rememberMe: boolean;
  idleTimeoutSeconds: number | null;
  warningSeconds: number;
  lastActiveAt: string;
  idleExpiresAt: string | null;
  expiresAt: string;
  serverTime: string;
}

export type SessionBroadcastMessage =
  | { type: 'ACTIVITY'; at: number }
  | { type: 'EXTENDED'; session: SessionStatus }
  | { type: 'EXPIRED' }
  | { type: 'LOGOUT' };