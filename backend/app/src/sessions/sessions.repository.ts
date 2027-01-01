import type { CreateSessionInput, Session } from './session.types.js';

export const SESSIONS_REPOSITORY = Symbol('SESSIONS_REPOSITORY');

export interface SessionsRepository {
  create(input: CreateSessionInput): Promise<Session>;
  /** Expiry is evaluated separately so it can be distinguished from revocation. */
  findUnrevokedById(id: string): Promise<Session | null>;
  extend(
    id: string,
    userId: string,
    now: Date,
    idleCutoff: Date,
  ): Promise<Session | null>;
  revoke(id: string, userId: string): Promise<boolean>;
}
