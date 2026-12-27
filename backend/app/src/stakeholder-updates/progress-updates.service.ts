import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ProgressUpdatesQueryDto } from './dto/queries.dto.js';
import { notFound } from './milestone-shares.service.js';
import { toProgressUpdate } from './stakeholder.mapper.js';
import { PIN_LIMIT, PROGRESS_UPDATE_LIST_CAP } from './stakeholder.rules.js';
import { STAKEHOLDER_MESSAGES } from './stakeholder.texts.js';
import type {
  ProgressUpdateResponse,
  ShareMutation,
} from './stakeholder.types.js';

/** One lock for every pin: the count and the pin happen as a unit. */
const PIN_LOCK_KEY = 1_300_013;

const UPDATE_INCLUDE = {
  project: { select: { name: true } },
} satisfies Prisma.ProgressUpdateInclude;

/** An update is public while its share is approved and its project is live. */
export const PUBLIC_UPDATE_WHERE = {
  milestone: { share: { is: { status: 'APPROVED' } } },
  project: { isArchived: false },
} satisfies Prisma.ProgressUpdateWhereInput;

function requireAdmin(user: AuthenticatedUser): void {
  if (user.role !== 'ADMIN') {
    throw apiError(
      HttpStatus.FORBIDDEN,
      'FORBIDDEN_ROLE',
      STAKEHOLDER_MESSAGES.forbidden,
    );
  }
}

/** Contract 10.7 to 10.9. Admin only. */
@Injectable()
export class ProgressUpdatesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Contract 10.7. */
  async list(
    user: AuthenticatedUser,
    query: ProgressUpdatesQueryDto,
  ): Promise<ProgressUpdateResponse[]> {
    requireAdmin(user);

    const rows = await this.prisma.progressUpdate.findMany({
      where: {
        ...PUBLIC_UPDATE_WHERE,
        ...(query.projectId ? { projectId: query.projectId } : {}),
      },
      include: UPDATE_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PROGRESS_UPDATE_LIST_CAP,
    });
    return rows.map(toProgressUpdate);
  }

  /** Contract 10.8. */
  async pin(
    user: AuthenticatedUser,
    updateId: string,
  ): Promise<ShareMutation<ProgressUpdateResponse>> {
    requireAdmin(user);

    const row = await this.prisma.$transaction(async (tx) => {
      // The count and the pin run one after another across all requests.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${PIN_LOCK_KEY})`;

      const update = await tx.progressUpdate.findFirst({
        where: { id: updateId, ...PUBLIC_UPDATE_WHERE },
        include: UPDATE_INCLUDE,
      });
      if (!update) {
        notFound();
      }

      // A shared lock on the share row: a rejection or a withdrawal that
      // holds the row finishes first, so a pin never lands on a hidden update.
      const visible = await tx.$queryRaw<Array<{ milestone_id: string }>>`
        SELECT milestone_id FROM milestone_shares
        WHERE milestone_id = ${update.milestoneId}::uuid AND status = 'APPROVED'
        FOR SHARE
      `;
      if (visible.length === 0) {
        notFound();
      }

      if (update.pinnedAt !== null) {
        return update;
      }

      const pinned = await tx.progressUpdate.count({
        where: { ...PUBLIC_UPDATE_WHERE, pinnedAt: { not: null } },
      });
      if (pinned >= PIN_LIMIT) {
        throw apiError(
          HttpStatus.CONFLICT,
          'TOO_MANY_PINNED',
          STAKEHOLDER_MESSAGES.tooManyPinned,
        );
      }

      return tx.progressUpdate.update({
        where: { id: updateId },
        data: {
          pinnedAt: new Date(),
          pinnedBy: user.id,
          pinnedByName: user.fullName,
        },
        include: UPDATE_INCLUDE,
      });
    });

    return {
      message: STAKEHOLDER_MESSAGES.pinned,
      data: toProgressUpdate(row),
    };
  }

  /** Contract 10.9. */
  async unpin(
    user: AuthenticatedUser,
    updateId: string,
  ): Promise<ShareMutation<ProgressUpdateResponse>> {
    requireAdmin(user);

    const row = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${PIN_LOCK_KEY})`;
      const existing = await tx.progressUpdate.findFirst({
        where: { id: updateId, project: { isArchived: false } },
        select: { id: true },
      });
      if (!existing) {
        notFound();
      }
      return tx.progressUpdate.update({
        where: { id: updateId },
        data: { pinnedAt: null, pinnedBy: null, pinnedByName: null },
        include: UPDATE_INCLUDE,
      });
    });

    return {
      message: STAKEHOLDER_MESSAGES.unpinned,
      data: toProgressUpdate(row),
    };
  }
}
