import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ShareQueueQueryDto } from './dto/queries.dto.js';
import { notFound } from './milestone-shares.service.js';
import {
  ProgressPublisherService,
  SHARE_INCLUDE,
} from './progress-publisher.service.js';
import { StakeholderViewService } from './stakeholder-view.service.js';
import { toShareReview, toViewInput } from './stakeholder.mapper.js';
import { SHARE_QUEUE_CAP } from './stakeholder.rules.js';
import { STAKEHOLDER_MESSAGES } from './stakeholder.texts.js';
import type {
  MilestoneShareReviewResponse,
  ShareMutation,
} from './stakeholder.types.js';

function requireAdmin(user: AuthenticatedUser): void {
  if (user.role !== 'ADMIN') {
    throw apiError(
      HttpStatus.FORBIDDEN,
      'FORBIDDEN_ROLE',
      STAKEHOLDER_MESSAGES.forbidden,
    );
  }
}

/** Contract 10.4 to 10.6. Admin only. */
@Injectable()
export class MilestoneShareDecisionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly views: StakeholderViewService,
    private readonly publisher: ProgressPublisherService,
  ) {}

  /** Contract 10.4. */
  async queue(
    user: AuthenticatedUser,
    query: ShareQueueQueryDto,
  ): Promise<MilestoneShareReviewResponse[]> {
    requireAdmin(user);
    const status = query.status ?? 'PENDING';

    const rows = await this.prisma.milestoneShare.findMany({
      where: { status, project: { isArchived: false } },
      include: SHARE_INCLUDE,
      orderBy:
        status === 'PENDING'
          ? [{ requestedAt: 'asc' }, { milestoneId: 'asc' }]
          : [
              { decidedAt: { sort: 'desc', nulls: 'last' } },
              { milestoneId: 'asc' },
            ],
      take: SHARE_QUEUE_CAP,
    });
    const views = await this.views.build(rows.map(toViewInput));
    return rows.flatMap((row) => {
      const view = views.get(row.milestoneId);
      return view ? [toShareReview(row, view)] : [];
    });
  }

  /** Contract 10.5. */
  async approve(
    user: AuthenticatedUser,
    milestoneId: string,
    expectedUpdatedAt: string,
  ): Promise<ShareMutation<MilestoneShareReviewResponse>> {
    requireAdmin(user);

    const data = await this.prisma.$transaction(async (tx) => {
      // One conditional update: still pending, not edited since the Admin
      // opened it, and the project is not archived.
      const result = await tx.milestoneShare.updateMany({
        where: {
          milestoneId,
          status: 'PENDING',
          updatedAt: new Date(expectedUpdatedAt),
          project: { isArchived: false },
        },
        data: {
          status: 'APPROVED',
          decidedBy: user.id,
          decidedByName: user.fullName,
          decidedAt: new Date(),
          rejectionReason: null,
        },
      });
      if (result.count === 0) {
        await this.explainNoMatch(tx, milestoneId, 'PENDING');
      }

      const approved = await tx.milestoneShare.findUniqueOrThrow({
        where: { milestoneId },
        include: SHARE_INCLUDE,
      });
      const view = await this.views.buildOne(toViewInput(approved), tx);
      // The snapshot write keeps the `updatedAt` the approval just set.
      const withSnapshot = await tx.milestoneShare.update({
        where: { milestoneId },
        data: {
          lastStatus: view.status,
          lastBand: view.band,
          updatedAt: approved.updatedAt,
        },
        include: SHARE_INCLUDE,
      });
      await this.publisher.publishShared(tx, withSnapshot, view);
      return toShareReview(withSnapshot, view);
    });

    return { message: STAKEHOLDER_MESSAGES.approved, data };
  }

  /** Contract 10.6. */
  async reject(
    user: AuthenticatedUser,
    milestoneId: string,
    expectedUpdatedAt: string,
    reason: string,
  ): Promise<ShareMutation<MilestoneShareReviewResponse>> {
    requireAdmin(user);

    return this.prisma.$transaction(async (tx) => {
      const before = await tx.milestoneShare.findFirst({
        where: { milestoneId, project: { isArchived: false } },
        select: { status: true },
      });
      if (!before) {
        notFound();
      }
      if (before.status === 'REJECTED') {
        this.notPending();
      }

      // Conditional on the status that was read, so a decision that landed
      // in between changes nothing here.
      const result = await tx.milestoneShare.updateMany({
        where: {
          milestoneId,
          status: before.status,
          updatedAt: new Date(expectedUpdatedAt),
          project: { isArchived: false },
        },
        data: {
          status: 'REJECTED',
          decidedBy: user.id,
          decidedByName: user.fullName,
          decidedAt: new Date(),
          rejectionReason: reason,
        },
      });
      if (result.count === 0) {
        await this.explainNoMatch(tx, milestoneId, before.status);
      }

      // The milestone leaves the page, so its updates are unpinned.
      await tx.progressUpdate.updateMany({
        where: { milestoneId, pinnedAt: { not: null } },
        data: { pinnedAt: null, pinnedBy: null, pinnedByName: null },
      });

      const rejected = await tx.milestoneShare.findUniqueOrThrow({
        where: { milestoneId },
        include: SHARE_INCLUDE,
      });
      const view = await this.views.buildOne(toViewInput(rejected), tx);
      return {
        message:
          before.status === 'APPROVED'
            ? STAKEHOLDER_MESSAGES.takenOff
            : STAKEHOLDER_MESSAGES.rejected,
        data: toShareReview(rejected, view),
      };
    });
  }

  private notPending(): never {
    throw apiError(
      HttpStatus.CONFLICT,
      'SHARE_NOT_PENDING',
      STAKEHOLDER_MESSAGES.notPending,
    );
  }

  /** Say why the conditional update changed nothing (contract 10.5, 10.6). */
  private async explainNoMatch(
    tx: Prisma.TransactionClient,
    milestoneId: string,
    expectedStatus: 'PENDING' | 'APPROVED',
  ): Promise<never> {
    const current = await tx.milestoneShare.findUnique({
      where: { milestoneId },
      select: { status: true, project: { select: { isArchived: true } } },
    });
    if (!current || current.project.isArchived) {
      notFound();
    }
    // Approve needs PENDING. Reject takes PENDING or APPROVED, so only a
    // rejected share is "not pending" there.
    const wrongState =
      expectedStatus === 'PENDING' && current.status !== 'PENDING';
    if (wrongState || current.status === 'REJECTED') {
      this.notPending();
    }
    throw apiError(
      HttpStatus.CONFLICT,
      'SHARE_CHANGED',
      STAKEHOLDER_MESSAGES.changed,
    );
  }
}
