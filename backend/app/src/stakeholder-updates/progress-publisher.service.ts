import { Injectable } from '@nestjs/common';
import type {
  MilestoneShareStatus,
  Prisma,
  ProgressUpdateKind,
  PublicMilestoneStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toViewInput, type ShareRow } from './stakeholder.mapper.js';
import {
  decidePublish,
  updateSummary,
  type PublishSnapshot,
} from './stakeholder.rules.js';
import {
  StakeholderViewService,
  type MilestoneView,
} from './stakeholder-view.service.js';

export const SHARE_INCLUDE = {
  milestone: { select: { name: true, targetDate: true } },
  project: {
    select: {
      name: true,
      ownerId: true,
      isArchived: true,
      owner: { select: { fullName: true } },
    },
  },
} satisfies Prisma.MilestoneShareInclude;

/** The share fields the publisher reads. */
type PublishableShare = Pick<
  ShareRow,
  'milestoneId' | 'projectId' | 'updatedAt' | 'lastStatus' | 'lastBand'
> & { status: MilestoneShareStatus };

/**
 * Publishes progress updates (contract 4.3). The update and the snapshot
 * change are written in one transaction, with a conditional update on the old
 * snapshot, so two runs never publish the same change twice.
 */
@Injectable()
export class ProgressPublisherService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly views: StakeholderViewService,
  ) {}

  /**
   * Evaluates one approved milestone (the job, contract 4.3). Returns the
   * kind that was published, or null when nothing was.
   */
  async evaluate(milestoneId: string): Promise<ProgressUpdateKind | null> {
    const share = await this.prisma.milestoneShare.findFirst({
      where: {
        milestoneId,
        status: 'APPROVED',
        project: { isArchived: false },
      },
      include: SHARE_INCLUDE,
    });
    if (!share) {
      return null;
    }

    const view = await this.views.buildOne(toViewInput(share));
    const decision = decidePublish(share, {
      status: view.status,
      band: view.band,
    });
    if (!decision.snapshotChanged) {
      return null;
    }

    return this.prisma.$transaction(async (tx) => {
      // Keeps the share's `updatedAt`: the job is not an edit, so an Admin
      // with the page open must not get a false SHARE_CHANGED.
      const moved = await tx.milestoneShare.updateMany({
        where: {
          milestoneId,
          status: 'APPROVED',
          updatedAt: share.updatedAt,
          lastStatus: share.lastStatus,
          lastBand: share.lastBand,
          project: { isArchived: false },
        },
        data: {
          lastStatus: decision.next.lastStatus,
          lastBand: decision.next.lastBand,
          updatedAt: share.updatedAt,
        },
      });
      if (moved.count === 0) {
        // Another run or an edit got there first.
        return null;
      }
      if (decision.kind) {
        await this.insertUpdate(tx, share, decision.kind, view, new Date());
      }
      return decision.kind;
    });
  }

  /** The `SHARED` update of an approval. The caller is inside the approval transaction. */
  async publishShared(
    tx: Prisma.TransactionClient,
    share: PublishableShare,
    view: MilestoneView,
  ): Promise<void> {
    await this.insertUpdate(tx, share, 'SHARED', view, new Date());
  }

  /**
   * After a PM changed the details of an approved share: a `DETAILS_CHANGED`
   * update, then the status and band rows of 4.3. Returns the kinds published.
   * The caller holds the share row lock and is inside the transaction.
   */
  async publishAfterDetailsEdit(
    tx: Prisma.TransactionClient,
    share: PublishableShare & { updatedAt: Date },
    view: MilestoneView,
  ): Promise<ProgressUpdateKind[]> {
    const published: ProgressUpdateKind[] = [];
    const at = new Date();
    await this.insertUpdate(tx, share, 'DETAILS_CHANGED', view, at);
    published.push('DETAILS_CHANGED');

    const decision = decidePublish(share satisfies PublishSnapshot, {
      status: view.status,
      band: view.band,
    });
    if (decision.snapshotChanged) {
      await tx.milestoneShare.update({
        where: { milestoneId: share.milestoneId },
        data: {
          lastStatus: decision.next.lastStatus,
          lastBand: decision.next.lastBand,
          // One edit bumps `updatedAt` once.
          updatedAt: share.updatedAt,
        },
      });
    }
    if (decision.kind) {
      await this.insertUpdate(
        tx,
        share,
        decision.kind,
        view,
        new Date(at.getTime() + 1),
      );
      published.push(decision.kind);
    }
    return published;
  }

  private async insertUpdate(
    tx: Prisma.TransactionClient,
    share: { milestoneId: string; projectId: string },
    kind: ProgressUpdateKind,
    view: MilestoneView,
    createdAt: Date,
  ): Promise<void> {
    await tx.progressUpdate.create({
      data: {
        projectId: share.projectId,
        milestoneId: share.milestoneId,
        kind,
        milestoneName: view.name,
        status: view.status satisfies PublicMilestoneStatus,
        completionPercent: view.completionPercent,
        targetDate: new Date(`${view.targetDate}T00:00:00.000Z`),
        nextAction: view.resolvedNextAction,
        responsibleName: view.responsibleName,
        summary: updateSummary(kind, {
          milestoneName: view.name,
          status: view.status,
          completionPercent: view.completionPercent,
          targetDate: view.targetDate,
          nextAction: view.resolvedNextAction,
          responsibleName: view.responsibleName,
        }),
        createdAt,
      },
    });
  }
}
