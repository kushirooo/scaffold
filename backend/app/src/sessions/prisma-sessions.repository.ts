import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateSessionInput, Session } from './session.types.js';
import type { SessionsRepository } from './sessions.repository.js';

@Injectable()
export class PrismaSessionsRepository implements SessionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateSessionInput): Promise<Session> {
    return this.prisma.session.create({ data: input });
  }

  findUnrevokedById(id: string): Promise<Session | null> {
    return this.prisma.session.findFirst({ where: { id, revokedAt: null } });
  }

  async extend(
    id: string,
    userId: string,
    now: Date,
    idleCutoff: Date,
  ): Promise<Session | null> {
    // Concurrent extensions must keep activity moving forward and leave revoked sessions untouched.
    const [session] = await this.prisma.session.updateManyAndReturn({
      where: {
        id,
        userId,
        revokedAt: null,
        rememberMe: false,
        expiresAt: { gt: now },
        lastActiveAt: { gt: idleCutoff, lt: now },
      },
      data: { lastActiveAt: now },
    });
    return session ?? null;
  }

  async revoke(id: string, userId: string): Promise<boolean> {
    const result = await this.prisma.session.updateMany({
      where: { id, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return result.count > 0;
  }
}
