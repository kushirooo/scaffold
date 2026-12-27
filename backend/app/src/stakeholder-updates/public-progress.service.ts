import { Injectable } from '@nestjs/common';
import type { HealthStatus } from '../dashboard/dashboard.types.js';
import type { PublicMilestoneStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PUBLIC_UPDATE_WHERE } from './progress-updates.service.js';
import { SHARE_INCLUDE } from './progress-publisher.service.js';
import { StakeholderViewService } from './stakeholder-view.service.js';
import {
  toPublicMilestone,
  toPublicProgressUpdate,
  toPublicProject,
  toPublicProgressUpdates,
  toViewInput,
  type UpdateRow,
} from './stakeholder.mapper.js';
import {
  compareProjectsForPublic,
  PIN_LIMIT,
  PUBLIC_MILESTONE_CAP,
  PUBLIC_PROJECT_CAP,
  PUBLIC_REFRESH_SECONDS,
  PUBLIC_UPDATE_CAP,
  publicProjectColour,
} from './stakeholder.rules.js';
import type {
  PublicMilestone,
  PublicProgressUpdates,
} from './stakeholder.types.js';

const UPDATE_INCLUDE = { project: { select: { name: true } } } as const;

interface ProjectDraft {
  id: string;
  name: string;
  health: HealthStatus;
  milestones: Array<{
    targetDate: string;
    name: string;
    id: string;
    item: PublicMilestone;
  }>;
}

/**
 * Contract 10.10. A fixed number of queries whatever the number of projects:
 * shares, task counts, members, the newest updates, the pinned updates.
 */
@Injectable()
export class PublicProgressService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly views: StakeholderViewService,
  ) {}

  async get(): Promise<PublicProgressUpdates> {
    const today = this.views.today();
    const shares = await this.prisma.milestoneShare.findMany({
      where: { status: 'APPROVED', project: { isArchived: false } },
      include: SHARE_INCLUDE,
    });
    const views = await this.views.build(
      shares.map(toViewInput),
      undefined,
      today,
    );

    const drafts = new Map<string, ProjectDraft>();
    const statusesByProject = new Map<string, PublicMilestoneStatus[]>();
    for (const share of shares) {
      const view = views.get(share.milestoneId);
      if (!view) {
        continue;
      }
      const draft = drafts.get(share.projectId) ?? {
        id: share.projectId,
        name: share.project.name,
        health: 'GREEN' as HealthStatus,
        milestones: [],
      };
      draft.milestones.push({
        targetDate: view.targetDate,
        name: view.name,
        id: share.milestoneId,
        item: toPublicMilestone(share.milestoneId, view),
      });
      drafts.set(share.projectId, draft);
      const statuses = statusesByProject.get(share.projectId) ?? [];
      statuses.push(view.status);
      statusesByProject.set(share.projectId, statuses);
    }
    for (const draft of drafts.values()) {
      draft.health = publicProjectColour(statusesByProject.get(draft.id) ?? []);
    }

    // The project order comes before the cap, so the 50 shown are the worst.
    const ordered = [...drafts.values()]
      .sort(compareProjectsForPublic)
      .slice(0, PUBLIC_PROJECT_CAP);
    const updates = await this.newestUpdates(ordered.map((draft) => draft.id));
    const pinned = await this.pinnedUpdates();

    return toPublicProgressUpdates({
      generatedAt: new Date(),
      today,
      refreshSeconds: PUBLIC_REFRESH_SECONDS,
      pinned: pinned.map(toPublicProgressUpdate),
      projects: ordered.map((draft) =>
        toPublicProject({
          projectId: draft.id,
          name: draft.name,
          health: draft.health,
          milestones: draft.milestones
            .sort(
              (left, right) =>
                compareText(left.targetDate, right.targetDate) ||
                compareText(left.name, right.name) ||
                compareText(left.id, right.id),
            )
            .slice(0, PUBLIC_MILESTONE_CAP)
            .map((milestone) => milestone.item),
          updates: (updates.get(draft.id) ?? []).map(toPublicProgressUpdate),
        }),
      ),
    });
  }

  /** The newest updates of each project, ranked in one query. */
  private async newestUpdates(
    projectIds: string[],
  ): Promise<Map<string, UpdateRow[]>> {
    const result = new Map<string, UpdateRow[]>();
    if (projectIds.length === 0) {
      return result;
    }

    const ranked = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM (
        SELECT u.id,
          ROW_NUMBER() OVER (
            PARTITION BY u.project_id ORDER BY u.created_at DESC, u.id DESC
          ) AS position
        FROM progress_updates u
        JOIN milestone_shares s
          ON s.milestone_id = u.milestone_id AND s.status = 'APPROVED'
        WHERE u.project_id = ANY(${projectIds}::uuid[])
      ) ranked
      WHERE position <= ${PUBLIC_UPDATE_CAP}
    `;
    if (ranked.length === 0) {
      return result;
    }

    const rows = await this.prisma.progressUpdate.findMany({
      where: { id: { in: ranked.map((row) => row.id) } },
      include: UPDATE_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    for (const row of rows) {
      const list = result.get(row.projectId) ?? [];
      list.push(row);
      result.set(row.projectId, list);
    }
    return result;
  }

  private pinnedUpdates(): Promise<UpdateRow[]> {
    return this.prisma.progressUpdate.findMany({
      where: { ...PUBLIC_UPDATE_WHERE, pinnedAt: { not: null } },
      include: UPDATE_INCLUDE,
      orderBy: [{ pinnedAt: 'desc' }, { id: 'desc' }],
      take: PIN_LIMIT,
    });
  }
}

function compareText(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}
