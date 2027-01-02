export interface Session {
  id: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  lastActiveAt: Date;
  rememberMe: boolean;
}

export interface CreateSessionInput {
  id: string;
  userId: string;
  expiresAt: Date;
  lastActiveAt: Date;
  rememberMe: boolean;
}
