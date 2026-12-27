import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import type { ShareMilestoneDto } from './dto/share-milestone.dto.js';
import {
  ProgressPublisherService,
  SHARE_INCLUDE,
} from './progress-publisher.service.js';
import { StakeholderViewService } from './stakeholder-view.service.js';
import {
  toMilestoneShare,
  toViewInput,
  type ShareRow,
} from './stakeholder.mapper.js';
import { STAKEHOLDER_MESSAGES } from './stakeholder.texts.js';
import type {
  MilestoneShareResponse,
  ShareMutation,
} from './stakeholder.types.js';

export function notFound(): never {
  throw apiError(
    HttpStatus.NOT_FOUND,
    'NOT_FOUND',
    STAKEHOLDER_MESSAGES.notFound,
  );
}

function forbidden(): never {
  throw apiError(
    HttpStatus.FORBIDDEN,
    'FORBIDDEN_ROLE',
    STAKEHOLDER_MESSAGES.forbidden,
  );
}

export interface PutResult extends ShareMutation<MilestoneShareResponse> {
  /** True when the share row was created (status 201). */
  created: boolean;
}

/** Takes the share row's lock. A no-op when there is no row. */
export async function lockShare(
  tx: Prisma.TransactionClient,
  milestoneId: string,
): Promise<void> {
  await tx.$queryRaw`
    SELECT milestone_id FROM milestone_shares
    WHERE milestone_id = ${milestoneId}::uuid
    FOR UPDATE
  `;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

/** Contract 10.1 to 10.3. The PM of the project only. */
@Injectable()
export class MilestoneSharesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
    private readonly views: StakeholderViewService,
    private readonly publisher: ProgressPublisherService,
  ) {}

  /** Contract 10.1. */
  async listForProject(
    user: AuthenticatedUser,
    projectId: string,
  ): Promise<MilestoneShareResponse[]> {
    await this.projectAccess.requireProjectManager(user, projectId);

    const rows = await this.prisma.milestoneShare.findMany({
      where: { projectId },
      include: SHARE_INCLUDE,
      orderBy: [{ milestone: { targetDate: 'asc' } }, { milestoneId: 'asc' }],
    });
    const views = await this.views.build(rows.map(toViewInput));
    return rows.map((row) =>
      toMilestoneShare(row, this.requireView(views.get(row.milestoneId))),
    );
  }

  /** Contract 10.2. */
  async put(
    user: AuthenticatedUser,
    milestoneId: string,
    input: ShareMilestoneDto,
  ): Promise<PutResult> {
    if (user.role !== 'PROJECT_MANAGER') {
      forbidden();
    }
    const milestone = await this.prisma.milestone.findUnique({
      where: { id: milestoneId },
      select: { id: true, projectId: true },
    });
    if (!milestone) {
      notFound();
    }
    const access = await this.projectAccess.requireProjectManager(
      user,
      milestone.projectId,
    );

    const nextAction = input.nextAction ?? null;
    const responsibleId = input.responsibleId ?? null;
    if (responsibleId !== null && !access.memberIds.has(responsibleId)) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        'RESPONSIBLE_NOT_MEMBER',
        STAKEHOLDER_MESSAGES.responsibleNotMember,
      );
    }

    // Two first PUTs can both find no row. The loser fails on the primary
    // key; it then runs again and finds the winner's row.
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.write(user, milestone, nextAction, responsibleId);
      } catch (error) {
        if (attempt === 0 && isUniqueViolation(error)) {
          continue;
        }
        throw error;
      }
    }
  }

  /** Contract 10.3. */
  async withdraw(
    user: AuthenticatedUser,
    milestoneId: string,
  ): Promise<ShareMutation<{ milestoneId: string }>> {
    if (user.role !== 'PROJECT_MANAGER') {
      forbidden();
    }
    const milestone = await this.prisma.milestone.findUnique({
      where: { id: milestoneId },
      select: { projectId: true },
    });
    if (!milestone) {
      notFound();
    }
    await this.projectAccess.requireProjectManager(user, milestone.projectId);

    await this.prisma.$transaction(async (tx) => {
      await lockShare(tx, milestoneId);
      const deleted = await tx.milestoneShare.deleteMany({
        where: { milestoneId },
      });
      if (deleted.count === 0) {
        notFound();
      }
      await tx.progressUpdate.updateMany({
        where: { milestoneId, pinnedAt: { not: null } },
        data: { pinnedAt: null, pinnedBy: null, pinnedByName: null },
      });
    });

    return {
      message: STAKEHOLDER_MESSAGES.shareWithdrawn,
      data: { milestoneId },
    };
  }

  private async write(
    user: AuthenticatedUser,
    milestone: { id: string; projectId: string },
    nextAction: string | null,
    responsibleId: string | null,
  ): Promise<PutResult> {
    return this.prisma.$transaction(async (tx) => {
      // A decision and an edit never overlap: the edit reads the status under
      // the lock, so it cannot publish after a rejection.
      await lockShare(tx, milestone.id);
      const existing = await tx.milestoneShare.findUnique({
        where: { milestoneId: milestone.id },
        include: SHARE_INCLUDE,
      });

      if (!existing) {
        const created = await tx.milestoneShare.create({
          data: {
            milestoneId: milestone.id,
            projectId: milestone.projectId,
            status: 'PENDING',
            nextAction,
            responsibleId,
            requestedBy: user.id,
            requestedByName: user.fullName,
            requestedAt: new Date(),
          },
          include: SHARE_INCLUDE,
        });
        return this.result(
          tx,
          created,
          true,
          STAKEHOLDER_MESSAGES.shareRequested,
        );
      }

      if (existing.status === 'REJECTED') {
        const requeued = await tx.milestoneShare.update({
          where: { milestoneId: milestone.id },
          data: {
            status: 'PENDING',
            nextAction,
            responsibleId,
            requestedBy: user.id,
            requestedByName: user.fullName,
            requestedAt: new Date(),
            decidedBy: null,
            decidedByName: null,
            decidedAt: null,
            rejectionReason: null,
          },
          include: SHARE_INCLUDE,
        });
        return this.result(
          tx,
          requeued,
          false,
          STAKEHOLDER_MESSAGES.shareRequested,
        );
      }

      const changed =
        existing.nextAction !== nextAction ||
        existing.responsibleId !== responsibleId;

      if (existing.status === 'PENDING') {
        const row = changed
          ? await tx.milestoneShare.update({
              where: { milestoneId: milestone.id },
              data: { nextAction, responsibleId },
              include: SHARE_INCLUDE,
            })
          : existing;
        return this.result(
          tx,
          row,
          false,
          STAKEHOLDER_MESSAGES.shareDetailsUpdated,
        );
      }

      // APPROVED: an unchanged PUT publishes nothing and writes nothing.
      if (!changed) {
        return this.result(
          tx,
          existing,
          false,
          STAKEHOLDER_MESSAGES.publicDetailsUpdated,
        );
      }
      const edited = await tx.milestoneShare.update({
        where: { milestoneId: milestone.id },
        data: { nextAction, responsibleId },
        include: SHARE_INCLUDE,
      });
      const view = await this.views.buildOne(toViewInput(edited), tx);
      await this.publisher.publishAfterDetailsEdit(tx, edited, view);
      const final = await tx.milestoneShare.findUniqueOrThrow({
        where: { milestoneId: milestone.id },
        include: SHARE_INCLUDE,
      });
      return {
        created: false,
        message: STAKEHOLDER_MESSAGES.publicDetailsUpdated,
        data: toMilestoneShare(final, view),
      };
    });
  }

  private async result(
    tx: Prisma.TransactionClient,
    row: ShareRow,
    created: boolean,
    message: string,
  ): Promise<PutResult> {
    const view = await this.views.buildOne(toViewInput(row), tx);
    return { created, message, data: toMilestoneShare(row, view) };
  }

  private requireView<T>(view: T | undefined): T {
    if (view === undefined) {
      throw new Error('Milestone view is missing');
    }
    return view;
  }
}
