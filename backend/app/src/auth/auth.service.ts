import { randomUUID } from 'node:crypto';
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Session } from '../sessions/session.types.js';
import {
  SESSIONS_REPOSITORY,
  type SessionsRepository,
} from '../sessions/sessions.repository.js';
import {
  USERS_REPOSITORY,
  type UsersRepository,
} from '../users/users.repository.js';
import type { User } from '../users/user.types.js';
import {
  INVALID_CREDENTIALS_MESSAGE,
  INVALID_SESSION_MESSAGE,
  type AccessTokenPayload,
  type AuthenticatedUser,
  type LoginResult,
} from './auth.types.js';
import { PasswordHasher } from './password-hasher.js';
import { isAccessTokenPayload } from './access-token.js';
import { dashboardPathForRole } from './role-dashboard.js';
import { createSessionTiming, sessionExpired } from './session-lifetime.js';

export interface SessionPrincipal {
  session: Session;
  user: AuthenticatedUser;
}

function toAuthenticatedUser(user: User): AuthenticatedUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
  };
}

@Injectable()
export class AuthService {
  private readonly idleTimeoutSeconds: number;
  private dummyHashPromise: Promise<string> | undefined;

  constructor(
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepository,
    @Inject(SESSIONS_REPOSITORY)
    private readonly sessions: SessionsRepository,
    private readonly hasher: PasswordHasher,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {
    this.idleTimeoutSeconds =
      config.getOrThrow<number>('SESSION_IDLE_MINUTES') * 60;
  }

  /**
   * AC1: valid credentials return the user, the landing path and the lifetime.
   * The signed token is returned separately so the controller can place it in
   * the httpOnly cookie; it never enters the response body.
   *
   * AC2: every failure returns the same generic 401 so the response never
   * reveals whether the email or the password was wrong.
   */
  async login(
    email: string,
    password: string,
    rememberMe = false,
  ): Promise<LoginResult> {
    const user = await this.users.findByEmail(email);

    if (!user) {
      // Burn a comparable amount of CPU so response time does not disclose
      // whether the account exists.
      await this.hasher.verify(await this.getDummyHash(), password);
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    const passwordMatches = await this.hasher.verify(
      user.passwordHash,
      password,
    );
    if (!passwordMatches || !user.isActive) {
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    const { fields, issuedAt, expiresIn } = createSessionTiming(
      this.config,
      rememberMe,
    );
    const session = await this.sessions.create({
      id: randomUUID(),
      userId: user.id,
      ...fields,
    });

    const payload: AccessTokenPayload = {
      sub: user.id,
      sid: session.id,
      tv: user.tokenVersion,
      role: user.role,
      email: user.email,
    };

    const token = await this.jwt.signAsync(
      { ...payload, iat: issuedAt },
      { expiresIn },
    );

    return {
      token,
      response: {
        user: toAuthenticatedUser(user),
        redirectTo: dashboardPathForRole(user.role),
        expiresIn,
      },
    };
  }

  /**
   * AC3: logout revokes the session row. Any token carrying that session id
   * stops working immediately, even before the JWT itself expires.
   */
  async logout(token: string | null): Promise<void> {
    if (!token) return;
    let payload: unknown;
    try {
      payload = await this.jwt.verifyAsync(token, { ignoreExpiration: true });
    } catch {
      return;
    }
    if (isAccessTokenPayload(payload)) {
      await this.sessions.revoke(payload.sid, payload.sub);
    }
  }

  /**
   * AC4 support: resolve the JWT's session and user claims against the
   * database on every protected request, so revocation, deactivation, role
   * changes and global `tokenVersion` invalidation take effect immediately.
   */
  async resolveSession(payload: AccessTokenPayload): Promise<SessionPrincipal> {
    const session = await this.requireSession(payload.sid, payload.sub);
    this.status(session);

    const user = await this.users.findById(payload.sub);
    if (
      !user ||
      !user.isActive ||
      user.role !== payload.role ||
      user.tokenVersion !== payload.tv
    ) {
      throw new UnauthorizedException(INVALID_SESSION_MESSAGE);
    }

    return {
      session,
      user: toAuthenticatedUser(user),
    };
  }

  status(session: Session, now = new Date()) {
    const idleExpiresAt = session.rememberMe
      ? null
      : new Date(
          session.lastActiveAt.getTime() + this.idleTimeoutSeconds * 1000,
        );
    if (session.expiresAt <= now || (idleExpiresAt && idleExpiresAt <= now)) {
      throw sessionExpired();
    }
    return {
      rememberMe: session.rememberMe,
      idleTimeoutSeconds: session.rememberMe ? null : this.idleTimeoutSeconds,
      warningSeconds: 300,
      lastActiveAt: session.lastActiveAt,
      idleExpiresAt,
      expiresAt: session.expiresAt,
      serverTime: now,
    };
  }

  async extendSession(session: Session) {
    const now = new Date();
    if (session.rememberMe) return this.status(session, now);
    const updated = await this.sessions.extend(
      session.id,
      session.userId,
      now,
      new Date(now.getTime() - this.idleTimeoutSeconds * 1000),
    );
    // A concurrent request may already have recorded more recent activity.
    return updated
      ? this.status(updated, now)
      : this.status(await this.requireSession(session.id, session.userId));
  }

  private async requireSession(id: string, userId: string) {
    const session = await this.sessions.findUnrevokedById(id);
    if (!session || session.userId !== userId) {
      throw new UnauthorizedException(INVALID_SESSION_MESSAGE);
    }
    return session;
  }

  private getDummyHash(): Promise<string> {
    this.dummyHashPromise ??= this.hasher.hash(
      'timing-equalisation-placeholder',
    );
    return this.dummyHashPromise;
  }
}
