import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AttachmentAccessRegistry } from '../attachments/attachment-access.registry.js';
import type { UploadedFile } from '../attachments/attachment.types.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import { todayInTimeZone } from '../common/date.js';
import type {
  ImpactAction,
  ImpactEntry,
  ImpactStatus,
  Prisma,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  impactEntry,
  impactFields,
  impactInclude,
  type EntryWithFiles,
} from './impact-mappers.js';
import {
  INVALID_IMPACT_DATE,
  type CreateImpactDto,
  type UpdateImpactDto,
} from './impact.dto.js';

type Actor = AuthenticatedUser;
type Change = {
  field: string;
  from: string | number | null;
  to: string | number | null;
};

const activeEntry = { deletedAt: null, project: { isArchived: false } };
const newestImpact = [
  { occurredOn: 'desc' },
  { id: 'asc' },
] satisfies Prisma.ImpactEntryOrderByWithRelationInput[];
const pending = {
  status: 'PENDING',
  verifiedBy: null,
  verifiedByName: null,
  verifiedAt: null,
} as const;

function notFound() {
  return apiError(404, 'NOT_FOUND', 'The item was not found.');
}

function projectScope(actor: Actor) {
  return {
    isArchived: false,
    ownerId: actor.role === 'ADMIN' ? undefined : actor.id,
  };
}

function verification(actor: Actor, at: Date) {
  return {
    status: 'VERIFIED' as const,
    verifiedBy: actor.id,
    verifiedByName: actor.fullName,
    verifiedAt: at,
  };
}

function fieldChanges(
  previous: ImpactEntry | null,
  next: ImpactEntry,
): Change[] {
  const before = previous ? impactFields(previous) : null;
  const after = impactFields(next);
  return (Object.keys(after) as (keyof typeof after)[]).flatMap((field) => {
    const from = before?.[field] ?? null;
    const to = after[field];
    return from === to ? [] : [{ field, from, to }];
  });
}

@Injectable()
export class ImpactService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly attachments: AttachmentsService,
    private readonly attachmentAccess: AttachmentAccessRegistry,
  ) {}

  onModuleInit() {
    this.attachmentAccess.register(
      'IMPACT_REPORT',
      async (actor, attachment) => {
        if (actor.role !== 'ADMIN' && actor.role !== 'PROJECT_MANAGER')
          return false;
        return (
          (await this.prisma.attachment.count({
            where: {
              id: attachment.id,
              kind: 'IMPACT_REPORT',
              impactEntry: {
                is: { ...activeEntry, project: projectScope(actor) },
              },
            },
          })) > 0
        );
      },
    );
  }

  async list(actor: Actor, projectId: string) {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, ...projectScope(actor) },
      select: {
        impactEntries: {
          where: { deletedAt: null },
          orderBy: newestImpact,
          take: 200,
          include: impactInclude,
        },
      },
    });
    if (!project) throw notFound();
    return { data: project.impactEntries.map(impactEntry) };
  }

  async create(actor: Actor, projectId: string, body: CreateImpactDto) {
    const occurredOn = this.date(body.occurredOn);
    return this.prisma.$transaction(async (tx) => {
      await this.lockProject(tx, actor, projectId);
      const row = await tx.impactEntry.create({
        data: {
          ...body,
          occurredOn,
          projectId,
          createdBy: actor.id,
          createdByName: actor.fullName,
          updatedBy: actor.id,
          updatedByName: actor.fullName,
        },
        include: impactInclude,
      });
      await this.log(tx, row, actor, 'CREATED', fieldChanges(null, row));
      return {
        message: 'Impact entry recorded and sent for verification.',
        data: impactEntry(row),
      };
    });
  }

  edit(actor: Actor, id: string, body: UpdateImpactDto) {
    if (Object.values(body).every((value) => value === undefined)) {
      throw apiError(400, 'VALIDATION_FAILED', 'Change at least one field.');
    }
    const occurredOn =
      body.occurredOn === undefined ? undefined : this.date(body.occurredOn);
    return this.change(actor, id, async (tx, previous) => {
      const update = this.editState(previous, actor);
      const row = await tx.impactEntry.update({
        where: { id },
        data: { ...body, occurredOn, ...update.data },
        include: impactInclude,
      });
      await this.log(tx, row, actor, 'UPDATED', [
        ...fieldChanges(previous, row),
        ...update.changes,
      ]);
      const message = update.changes.length
        ? 'Impact entry updated and sent for verification again.'
        : previous.status === 'VERIFIED'
          ? 'Impact entry updated and verified again.'
          : 'Impact entry updated.';
      return { message, data: impactEntry(row) };
    });
  }

  remove(actor: Actor, id: string) {
    return this.change(actor, id, async (tx, previous) => {
      if (actor.role !== 'ADMIN' && previous.status === 'VERIFIED') {
        throw apiError(
          409,
          'IMPACT_VERIFIED',
          'Only an admin can delete a verified impact entry.',
        );
      }
      const version = this.version(previous, actor);
      const row = await tx.impactEntry.update({
        where: { id },
        data: { ...version, deletedAt: version.updatedAt },
      });
      await this.log(tx, row, actor, 'DELETED', []);
      return { message: 'Impact entry deleted.', data: { id } };
    });
  }

  addFile(actor: Actor, id: string, file: UploadedFile | undefined) {
    return this.change(actor, id, async (tx, previous) => {
      if (previous.files.length >= 5) {
        throw apiError(
          409,
          'TOO_MANY_FILES',
          'An impact entry can have at most 5 files.',
        );
      }
      const stored = await this.attachments.store({
        file,
        kind: 'IMPACT_REPORT',
        uploader: actor,
        tx,
      });
      await tx.attachment.update({
        where: { id: stored.id },
        data: { impactEntryId: id },
        select: { id: true },
      });
      return this.recordFile(
        tx,
        previous,
        actor,
        'FILE_ADDED',
        stored.fileName,
      );
    });
  }

  removeFile(actor: Actor, id: string, attachmentId: string) {
    return this.change(actor, id, async (tx, previous) => {
      const file = previous.files.find((item) => item.id === attachmentId);
      if (!file) throw notFound();
      await this.attachments.delete(file.id, tx);
      return this.recordFile(
        tx,
        previous,
        actor,
        'FILE_REMOVED',
        file.fileName,
      );
    });
  }

  verify(actor: Actor, id: string, expectedUpdatedAt: string) {
    return this.change(actor, id, async (tx, previous) => {
      if (previous.status !== 'PENDING') {
        throw apiError(
          409,
          'IMPACT_NOT_PENDING',
          'This impact entry is already verified.',
        );
      }
      const version = this.version(previous, actor);
      const row = await tx.impactEntry.updateManyAndReturn({
        where: {
          id,
          status: 'PENDING',
          updatedAt: new Date(expectedUpdatedAt),
          deletedAt: null,
        },
        data: { ...version, ...verification(actor, version.updatedAt) },
      });
      if (!row[0]) {
        throw apiError(
          409,
          'IMPACT_CHANGED',
          'This impact entry changed after you opened it. Reload it and check it again.',
        );
      }
      await this.log(tx, row[0], actor, 'VERIFIED', []);
      return {
        message: 'Impact entry verified.',
        data: impactEntry({ ...row[0], files: previous.files }),
      };
    });
  }

  unverify(actor: Actor, id: string, reason: string) {
    return this.change(actor, id, async (tx, previous) => {
      if (previous.status !== 'VERIFIED') {
        throw apiError(
          409,
          'IMPACT_NOT_VERIFIED',
          'This impact entry is not verified.',
        );
      }
      const row = await tx.impactEntry.update({
        where: { id },
        data: { ...this.version(previous, actor), ...pending },
        include: impactInclude,
      });
      await this.log(tx, row, actor, 'UNVERIFIED', [
        { field: 'reason', from: null, to: reason },
      ]);
      return { message: 'Verification removed.', data: impactEntry(row) };
    });
  }

  async queue(status: ImpactStatus = 'PENDING') {
    const rows = await this.prisma.impactEntry.findMany({
      where: { ...activeEntry, status },
      orderBy: [
        status === 'PENDING' ? { updatedAt: 'asc' } : { verifiedAt: 'desc' },
        { id: 'asc' },
      ],
      take: 200,
      include: { ...impactInclude, project: { select: { name: true } } },
    });
    return {
      data: rows.map((row) => ({
        ...impactEntry(row),
        projectName: row.project.name,
      })),
    };
  }

  async history(actor: Actor, id: string) {
    const row = await this.prisma.impactEntry.findFirst({
      where: { id, project: projectScope(actor) },
      select: {
        title: true,
        logs: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: 200,
          select: {
            id: true,
            entryId: true,
            action: true,
            changes: true,
            actorName: true,
            actorRole: true,
            createdAt: true,
          },
        },
      },
    });
    if (!row) throw notFound();
    return { data: row.logs.map((log) => ({ ...log, entryTitle: row.title })) };
  }

  private date(value: string) {
    const today = todayInTimeZone(
      this.config.getOrThrow<string>('APP_TIMEZONE'),
    );
    if (value < '2000-01-01' || value > today) {
      throw apiError(400, 'INVALID_IMPACT_DATE', INVALID_IMPACT_DATE);
    }
    return new Date(value);
  }

  private change<T>(
    actor: Actor,
    id: string,
    callback: (tx: Prisma.TransactionClient, row: EntryWithFiles) => Promise<T>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const scope = { id, ...activeEntry, project: projectScope(actor) };
      const candidate = await tx.impactEntry.findFirst({
        where: scope,
        select: { projectId: true },
      });
      if (!candidate) throw notFound();
      await this.lockProject(tx, actor, candidate.projectId);
      const row = await tx.impactEntry.findFirst({
        where: scope,
        include: impactInclude,
      });
      if (!row) throw notFound();
      return callback(tx, row);
    });
  }

  private async lockProject(
    tx: Prisma.TransactionClient,
    actor: Actor,
    projectId: string,
  ) {
    // Serialize writes and file quotas and coordinate with project archival.
    const [project] = await tx.$queryRaw<{ ownerId: string }[]>`
      SELECT owner_id AS "ownerId" FROM projects
      WHERE id = ${projectId}::uuid AND NOT is_archived
      FOR UPDATE
    `;
    if (!project || (actor.role !== 'ADMIN' && project.ownerId !== actor.id))
      throw notFound();
  }

  private version(row: ImpactEntry, actor: Actor) {
    return {
      updatedAt: new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1)),
      updatedBy: actor.id,
      updatedByName: actor.fullName,
    };
  }

  private editState(previous: ImpactEntry, actor: Actor) {
    const version = this.version(previous, actor);
    if (previous.status === 'PENDING') return { data: version, changes: [] };
    if (actor.role === 'ADMIN') {
      return {
        data: { ...version, ...verification(actor, version.updatedAt) },
        changes: [],
      };
    }
    return {
      data: { ...version, ...pending },
      changes: [{ field: 'status', from: 'VERIFIED', to: 'PENDING' }],
    };
  }

  private async recordFile(
    tx: Prisma.TransactionClient,
    previous: ImpactEntry,
    actor: Actor,
    action: 'FILE_ADDED' | 'FILE_REMOVED',
    name: string,
  ) {
    const update = this.editState(previous, actor);
    const row = await tx.impactEntry.update({
      where: { id: previous.id },
      data: update.data,
      include: impactInclude,
    });
    const added = action === 'FILE_ADDED';
    await this.log(tx, row, actor, action, [
      { field: 'file', from: added ? null : name, to: added ? name : null },
      ...update.changes,
    ]);
    const verb = added ? 'added' : 'removed';
    const suffix = update.changes.length
      ? ' and entry sent for verification again'
      : '';
    return { message: `File ${verb}${suffix}.`, data: impactEntry(row) };
  }

  private log(
    tx: Prisma.TransactionClient,
    row: ImpactEntry,
    actor: Actor,
    action: ImpactAction,
    changes: Change[],
  ) {
    return tx.impactChangeLog.create({
      data: {
        projectId: row.projectId,
        entryId: row.id,
        action,
        changes,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        createdAt: row.updatedAt,
      },
    });
  }
}
