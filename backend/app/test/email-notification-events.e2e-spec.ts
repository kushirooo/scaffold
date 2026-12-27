import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ACCESS_TOKEN_COOKIE } from '../src/auth/auth.types.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import {
  addDays,
  formatDisplayDate,
  todayInTimeZone,
} from '../src/common/date.js';
import { DeadlineRemindersJob } from '../src/email-notifications/deadline-reminders.job.js';
import { EmailNotificationsService } from '../src/email-notifications/email-notifications.service.js';
import type { NotificationType } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
const PREFIX = 'US21 events ';
const USER_PREFIX = 'us21-events-';
const TIME_ZONE = process.env.APP_TIMEZONE ?? 'Asia/Kuala_Lumpur';
const TODAY = todayInTimeZone(TIME_ZONE);
const YESTERDAY = addDays(TODAY, -1);

if (!PASSWORD) {
  throw new Error('SEED_PASSWORD is not set for the e2e suite.');
}

function accessCookie(response: request.Response): string {
  const raw = response.headers['set-cookie'];
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const token = cookies.find((cookie) =>
    cookie.startsWith(`${ACCESS_TOKEN_COOKIE}=`),
  );
  if (!token) {
    throw new Error(`Login did not set the ${ACCESS_TOKEN_COOKIE} cookie`);
  }
  return token.split(';', 1)[0];
}

function dateOf(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

describe('US21 task and milestone notifications (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let job: DeadlineRemindersJob;
  let notifications: EmailNotificationsService;
  let emitter: EventEmitter2;
  let pmCookie: string;
  let pmId: string;
  let pmName: string;
  let workerCookie: string;
  let workerId: string;
  /** A second worker, created here so the shared worker's counts stay clean. */
  let extraId: string;
  const createdUserIds: string[] = [];

  async function login(
    email: string,
  ): Promise<{ cookie: string; id: string; name: string }> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .set(CSRF)
      .send({ email, password: PASSWORD })
      .expect(200);
    return {
      cookie: accessCookie(response),
      id: response.body.user.id as string,
      name: response.body.user.fullName as string,
    };
  }

  async function createUser(label: string, isActive = true): Promise<string> {
    const user = await prisma.user.create({
      data: {
        email: `${USER_PREFIX}${label}-${Date.now()}@rafconsult.test`,
        fullName: `US21 ${label}`,
        role: 'WORKER',
        isActive,
      },
    });
    createdUserIds.push(user.id);
    return user.id;
  }

  async function createProject(name: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/projects')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        name: `${PREFIX}${name}`,
        description: 'US21 notification coverage.',
        startDate: addDays(TODAY, -30),
        endDate: addDays(TODAY, 90),
        budget: 1000,
      })
      .expect(201);
    return response.body.id as string;
  }

  /** Direct rows: the US04 assignment route would notify the shared worker. */
  async function addMembers(
    projectId: string,
    userIds: readonly string[],
  ): Promise<void> {
    await prisma.projectMember.createMany({
      data: userIds.map((userId) => ({ projectId, userId, role: 'MEMBER' })),
    });
  }

  async function createMilestone(
    projectId: string,
    name: string,
    targetDate = addDays(TODAY, 10),
  ): Promise<string> {
    const milestone = await prisma.milestone.create({
      data: { projectId, name, targetDate: dateOf(targetDate) },
    });
    return milestone.id;
  }

  async function createTask(
    projectId: string,
    overrides: Record<string, unknown> = {},
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post(`/projects/${projectId}/tasks`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        title: 'US21 task',
        dueDate: addDays(TODAY, 2),
        priority: 'MEDIUM',
        assigneeId: workerId,
        ...overrides,
      })
      .expect(201);
    return (response.body.data as { id: string }).id;
  }

  function patchTask(taskId: string, body: Record<string, unknown>) {
    return request(app.getHttpServer())
      .patch(`/tasks/${taskId}`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send(body);
  }

  function patchStatus(taskId: string, status: string) {
    return request(app.getHttpServer())
      .patch(`/tasks/${taskId}/status`)
      .set('Cookie', workerCookie)
      .set(CSRF)
      .send({ status });
  }

  function patchMilestone(milestoneId: string, body: Record<string, unknown>) {
    return request(app.getHttpServer())
      .patch(`/milestones/${milestoneId}`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send(body);
  }

  function notesOf(projectId: string, userId: string, type?: NotificationType) {
    return prisma.notification.findMany({
      where: { projectId, userId, ...(type === undefined ? {} : { type }) },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** The job, but only for the projects of one test. */
  function remind(...projectIds: string[]) {
    return job.remindAll(undefined, { today: TODAY, projectIds });
  }

  async function cleanup(): Promise<void> {
    const projects = await prisma.project.findMany({
      where: { name: { startsWith: PREFIX } },
      select: { id: true },
    });
    const projectIds = projects.map((project) => project.id);
    const [tasks, milestones] = await Promise.all([
      prisma.task.findMany({
        where: { projectId: { in: projectIds } },
        select: { id: true },
      }),
      prisma.milestone.findMany({
        where: { projectId: { in: projectIds } },
        select: { id: true },
      }),
    ]);
    const ids = [...tasks, ...milestones].map((row) => row.id);
    if (ids.length > 0) {
      await prisma.notificationKey.deleteMany({
        where: { OR: ids.map((id) => ({ key: { contains: id } })) },
      });
    }
    // Notifications, tasks and milestones go with the project.
    await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
    await prisma.user.deleteMany({
      where: { email: { startsWith: USER_PREFIX } },
    });
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app, moduleFixture.get(ConfigService));
    await app.init();
    prisma = moduleFixture.get(PrismaService);
    job = app.get(DeadlineRemindersJob);
    notifications = app.get(EmailNotificationsService);
    emitter = app.get(EventEmitter2);

    ({
      cookie: pmCookie,
      id: pmId,
      name: pmName,
    } = await login('pm@rafconsult.test'));
    ({ cookie: workerCookie, id: workerId } = await login(
      'worker@rafconsult.test',
    ));
    await cleanup();
    extraId = await createUser('extra');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    if (prisma) {
      await cleanup();
    }
    if (app) {
      await app.close();
    }
  });

  describe('task assigned', () => {
    it('notifies the assignee on create, with the contract text and link', async () => {
      const projectId = await createProject('assign-create');
      await addMembers(projectId, [workerId]);

      const taskId = await createTask(projectId, {
        title: 'Pour slab, Block A',
        dueDate: addDays(TODAY, 5),
      });

      const [note, ...rest] = await notesOf(projectId, workerId);
      expect(rest).toHaveLength(0);
      expect(note).toMatchObject({
        type: 'TASK_ASSIGNED',
        title: 'New task assigned',
        message: `${pmName} assigned you "Pour slab, Block A" in ${PREFIX}assign-create. Due ${formatDisplayDate(addDays(TODAY, 5))}.`,
        link: `/projects/${projectId}/tasks/${taskId}`,
        readAt: null,
        emailProcessedAt: null,
      });
      // The actor is not notified.
      expect(await notesOf(projectId, pmId)).toHaveLength(0);
    });

    it('notifies only the new assignee on reassign, and nobody on other edits', async () => {
      const projectId = await createProject('assign-update');
      await addMembers(projectId, [workerId, extraId]);
      const taskId = await createTask(projectId);
      expect(await notesOf(projectId, workerId)).toHaveLength(1);

      // Editing without reassigning notifies nobody.
      await patchTask(taskId, { title: 'US21 renamed' }).expect(200);
      await patchTask(taskId, { assigneeId: workerId }).expect(200);
      expect(await notesOf(projectId, workerId)).toHaveLength(1);
      expect(await notesOf(projectId, extraId)).toHaveLength(0);

      // Reassigning notifies the new assignee only.
      await patchTask(taskId, { assigneeId: extraId }).expect(200);
      const [note, ...rest] = await notesOf(projectId, extraId);
      expect(rest).toHaveLength(0);
      expect(note).toMatchObject({
        type: 'TASK_ASSIGNED',
        message: expect.stringContaining('assigned you "US21 renamed"'),
        link: `/projects/${projectId}/tasks/${taskId}`,
      });
      expect(await notesOf(projectId, workerId)).toHaveLength(1);
    });

    it('does not notify an assignee who is no longer active', async () => {
      const projectId = await createProject('assign-inactive');
      const inactiveId = await createUser('inactive-assignee');
      await addMembers(projectId, [inactiveId]);
      // Active when assigned (the route requires it), inactive at notify time.
      vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce(null);
      await createTask(projectId, { assigneeId: inactiveId });
      expect(await notesOf(projectId, inactiveId)).toHaveLength(0);
    });
  });

  describe('milestone complete', () => {
    it('notifies the members except the actor, once per day', async () => {
      const projectId = await createProject('complete');
      await addMembers(projectId, [workerId, extraId]);
      const milestoneId = await createMilestone(projectId, 'Foundation');
      const taskId = await createTask(projectId, { milestoneId });
      const complete = (userId: string) =>
        notesOf(projectId, userId, 'MILESTONE_UPDATE');

      await patchStatus(taskId, 'IN_PROGRESS').expect(200);
      expect(await complete(pmId)).toHaveLength(0);

      await patchStatus(taskId, 'COMPLETED').expect(200);
      for (const userId of [pmId, extraId]) {
        const [note, ...rest] = await complete(userId);
        expect(rest).toHaveLength(0);
        expect(note).toMatchObject({
          title: 'Milestone complete',
          message: `Milestone "Foundation" in ${PREFIX}complete is complete.`,
          link: `/projects/${projectId}?tab=overview`,
        });
      }
      // The worker made the change.
      expect(await complete(workerId)).toHaveLength(0);
      expect(
        await prisma.notificationKey.count({
          where: { key: `milestone-complete:${milestoneId}:${TODAY}` },
        }),
      ).toBe(1);

      // Reopen the milestone with a new task and complete it again today.
      const second = await createTask(projectId, { milestoneId });
      await patchStatus(second, 'IN_PROGRESS').expect(200);
      await patchStatus(second, 'COMPLETED').expect(200);
      expect(await complete(pmId)).toHaveLength(1);
      expect(await complete(extraId)).toHaveLength(1);
    });

    it('completes a milestone when its last open task is deleted', async () => {
      const projectId = await createProject('complete-delete');
      await addMembers(projectId, [workerId, extraId]);
      const milestoneId = await createMilestone(projectId, 'Walls');
      const done = await createTask(projectId, { milestoneId });
      const open = await createTask(projectId, { milestoneId });
      await patchStatus(done, 'IN_PROGRESS').expect(200);
      await patchStatus(done, 'COMPLETED').expect(200);
      // One task is still open: nothing yet.
      expect(
        await notesOf(projectId, extraId, 'MILESTONE_UPDATE'),
      ).toHaveLength(0);

      await request(app.getHttpServer())
        .delete(`/tasks/${open}`)
        .set('Cookie', pmCookie)
        .set(CSRF)
        .expect(200);

      // The PM deleted it: the worker and the extra member are told.
      expect(await notesOf(projectId, pmId, 'MILESTONE_UPDATE')).toHaveLength(
        0,
      );
      expect(
        await notesOf(projectId, workerId, 'MILESTONE_UPDATE'),
      ).toHaveLength(1);
      expect(
        await notesOf(projectId, extraId, 'MILESTONE_UPDATE'),
      ).toHaveLength(1);
    });

    it('completes the old milestone when its last open task moves away', async () => {
      const projectId = await createProject('complete-move');
      await addMembers(projectId, [workerId, extraId]);
      const first = await createMilestone(projectId, 'First');
      const second = await createMilestone(projectId, 'Second');
      const done = await createTask(projectId, { milestoneId: first });
      const open = await createTask(projectId, { milestoneId: first });
      await patchStatus(done, 'IN_PROGRESS').expect(200);
      await patchStatus(done, 'COMPLETED').expect(200);
      expect(
        await notesOf(projectId, extraId, 'MILESTONE_UPDATE'),
      ).toHaveLength(0);

      await patchTask(open, { milestoneId: second }).expect(200);

      const notes = await notesOf(projectId, extraId, 'MILESTONE_UPDATE');
      expect(notes.map((note) => note.message)).toEqual([
        `Milestone "First" in ${PREFIX}complete-move is complete.`,
      ]);
    });

    it('notifies only when this write completes the milestone, not when it already was complete', async () => {
      const projectId = await createProject('complete-already');
      await addMembers(projectId, [workerId, extraId]);
      const milestoneId = await createMilestone(projectId, 'Slab');
      const taskId = await createTask(projectId, { milestoneId });
      await patchStatus(taskId, 'IN_PROGRESS').expect(200);
      await patchStatus(taskId, 'COMPLETED').expect(200);
      const completeNotes = () =>
        notesOf(projectId, extraId, 'MILESTONE_UPDATE');
      expect(await completeNotes()).toHaveLength(1);

      // A later day: the once-a-day key is free again, the milestone is still
      // complete, and a change that lists it must not announce it a second time.
      vi.spyOn(notifications, 'today').mockReturnValue(addDays(TODAY, 1));
      for (const change of ['UPDATED', 'DELETED'] as const) {
        await emitter.emitAsync('task.changed', {
          taskId,
          projectId,
          actorId: pmId,
          actorName: pmName,
          change,
          assigneeId: workerId,
          previousAssigneeId: workerId,
          milestoneIds: [milestoneId],
          previouslyCompleteMilestoneIds: [milestoneId],
        });
      }
      expect(await completeNotes()).toHaveLength(1);

      // Control: the same event for a milestone that was NOT complete before
      // is news on the new day.
      await emitter.emitAsync('task.changed', {
        taskId,
        projectId,
        actorId: pmId,
        actorName: pmName,
        change: 'UPDATED',
        assigneeId: workerId,
        previousAssigneeId: workerId,
        milestoneIds: [milestoneId],
        previouslyCompleteMilestoneIds: [],
      });
      expect(await completeNotes()).toHaveLength(2);
    });

    it('reports a milestone that was complete as not complete before a write that reopens it', async () => {
      const projectId = await createProject('complete-reopen');
      await addMembers(projectId, [workerId, extraId]);
      const milestoneId = await createMilestone(projectId, 'Roofing');
      const done = await createTask(projectId, { milestoneId });
      await patchStatus(done, 'IN_PROGRESS').expect(200);
      await patchStatus(done, 'COMPLETED').expect(200);
      const loose = await createTask(projectId);
      const spy = vi.spyOn(emitter, 'emitAsync');

      // Moving an open task in reopens the complete milestone: no notice.
      await patchTask(loose, { milestoneId }).expect(200);
      const payload = spy.mock.calls.find(
        ([event]) => event === 'task.changed',
      )?.[1] as { previouslyCompleteMilestoneIds: string[] };
      expect(payload.previouslyCompleteMilestoneIds).toEqual([milestoneId]);
      expect(
        await notesOf(projectId, extraId, 'MILESTONE_UPDATE'),
      ).toHaveLength(1);
    });

    it('sends nothing when the milestone has open tasks or no tasks', async () => {
      const projectId = await createProject('complete-open');
      await addMembers(projectId, [workerId, extraId]);
      const milestoneId = await createMilestone(projectId, 'Open');
      await createMilestone(projectId, 'Empty');
      const done = await createTask(projectId, { milestoneId });
      await createTask(projectId, { milestoneId });
      await patchStatus(done, 'IN_PROGRESS').expect(200);
      await patchStatus(done, 'COMPLETED').expect(200);
      expect(
        await notesOf(projectId, extraId, 'MILESTONE_UPDATE'),
      ).toHaveLength(0);
    });
  });

  describe('milestone date moved', () => {
    it('notifies the members except the actor, and only when the date changes', async () => {
      const projectId = await createProject('moved');
      await addMembers(projectId, [workerId, extraId]);
      const from = addDays(TODAY, 10);
      const to = addDays(TODAY, 24);
      const milestoneId = await createMilestone(projectId, 'Roof', from);

      await patchMilestone(milestoneId, { targetDate: from }).expect(200);
      await patchMilestone(milestoneId, { name: 'Roof deck' }).expect(200);
      expect(await notesOf(projectId, extraId)).toHaveLength(0);

      await patchMilestone(milestoneId, { targetDate: to }).expect(200);
      for (const userId of [workerId, extraId]) {
        const [note, ...rest] = await notesOf(projectId, userId);
        expect(rest).toHaveLength(0);
        expect(note).toMatchObject({
          type: 'MILESTONE_UPDATE',
          title: 'Milestone date changed',
          message: `Milestone "Roof deck" in ${PREFIX}moved moved from ${formatDisplayDate(from)} to ${formatDisplayDate(to)}.`,
          link: `/projects/${projectId}?tab=overview`,
        });
      }
      expect(await notesOf(projectId, pmId)).toHaveLength(0);
    });
  });

  describe('deadline reminders', () => {
    it('sends the three reminder kinds once, however often the job runs', async () => {
      const projectId = await createProject('reminders');
      await addMembers(projectId, [workerId, extraId]);
      const taskId = await createTask(projectId, {
        title: 'Due now',
        dueDate: TODAY,
      });
      const dueMilestone = await createMilestone(projectId, 'Due', TODAY);
      const overdueMilestone = await createMilestone(
        projectId,
        'Late',
        YESTERDAY,
      );
      // Two of three tasks done: 66%, never rounded up.
      for (let index = 0; index < 3; index += 1) {
        const id = await createTask(projectId, {
          milestoneId: overdueMilestone,
          dueDate: addDays(TODAY, 3),
        });
        if (index < 2) {
          await patchStatus(id, 'IN_PROGRESS').expect(200);
          await patchStatus(id, 'COMPLETED').expect(200);
        }
      }
      await prisma.notification.deleteMany({ where: { projectId } });
      await prisma.notificationKey.deleteMany({
        where: { key: { contains: overdueMilestone } },
      });

      const [first, second] = [
        await remind(projectId),
        await remind(projectId),
      ];

      expect(first).toEqual({ created: 5, failed: 0 });
      expect(second).toEqual({ created: 0, failed: 0 });

      const workerNotes = await notesOf(projectId, workerId);
      expect(workerNotes.map((note) => note.title).sort()).toEqual([
        'Milestone overdue',
        'Task due today',
      ]);
      const taskNote = workerNotes.find(
        (note) => note.title === 'Task due today',
      );
      expect(taskNote).toMatchObject({
        type: 'DEADLINE_APPROACHING',
        message: `"Due now" in ${PREFIX}reminders is due today (${formatDisplayDate(TODAY)}).`,
        link: `/projects/${projectId}/tasks/${taskId}`,
      });
      const overdue = workerNotes.find(
        (note) => note.title === 'Milestone overdue',
      );
      expect(overdue).toMatchObject({
        type: 'MILESTONE_UPDATE',
        message: `Milestone "Late" in ${PREFIX}reminders is overdue. It was due ${formatDisplayDate(YESTERDAY)} and is 66% complete.`,
        link: `/projects/${projectId}?tab=overview`,
      });

      // The owner gets the milestone due today and the overdue notice.
      const ownerNotes = await notesOf(projectId, pmId);
      expect(ownerNotes.map((note) => note.title).sort()).toEqual([
        'Milestone due today',
        'Milestone overdue',
      ]);
      expect(
        ownerNotes.find((note) => note.title === 'Milestone due today')
          ?.message,
      ).toBe(
        `Milestone "Due" in ${PREFIX}reminders is due today and is 0% complete.`,
      );
      expect(
        await prisma.notificationKey.count({
          where: {
            key: {
              in: [
                `deadline:task:${taskId}:${TODAY}`,
                `deadline:milestone:${dueMilestone}:${TODAY}`,
                `milestone-overdue:${overdueMilestone}:${YESTERDAY}`,
              ],
            },
          },
        }),
      ).toBe(3);
    });

    it('creates one set when two runs start together', async () => {
      const projectId = await createProject('concurrent');
      await addMembers(projectId, [workerId, extraId]);
      await createTask(projectId, { dueDate: TODAY });
      await createMilestone(projectId, 'Late', YESTERDAY);
      await prisma.notification.deleteMany({ where: { projectId } });

      const runs = await Promise.all([
        remind(projectId),
        remind(projectId),
        remind(projectId),
      ]);

      expect(runs.reduce((sum, run) => sum + run.created, 0)).toBe(4);
      expect(await prisma.notification.count({ where: { projectId } })).toBe(4);
    });

    it('skips completed milestones, finished tasks and other dates', async () => {
      const projectId = await createProject('reminders-skip');
      await addMembers(projectId, [workerId]);
      const doneMilestone = await createMilestone(projectId, 'Done', TODAY);
      const done = await createTask(projectId, {
        milestoneId: doneMilestone,
        dueDate: TODAY,
      });
      await patchStatus(done, 'IN_PROGRESS').expect(200);
      await patchStatus(done, 'COMPLETED').expect(200);
      await createMilestone(projectId, 'Tomorrow', addDays(TODAY, 1));
      await createMilestone(projectId, 'Long ago', addDays(TODAY, -5));
      await createTask(projectId, { dueDate: addDays(TODAY, 1) });
      const deleted = await createTask(projectId, { dueDate: TODAY });
      await request(app.getHttpServer())
        .delete(`/tasks/${deleted}`)
        .set('Cookie', pmCookie)
        .set(CSRF)
        .expect(200);
      await prisma.notification.deleteMany({ where: { projectId } });

      expect(await remind(projectId)).toEqual({ created: 0, failed: 0 });
      expect(await prisma.notification.count({ where: { projectId } })).toBe(0);
    });

    it('skips an archived project, an inactive user and a removed member', async () => {
      // Archived project.
      const archivedId = await createProject('reminders-archived');
      await addMembers(archivedId, [workerId]);
      await createTask(archivedId, { dueDate: TODAY });
      await createMilestone(archivedId, 'Due', TODAY);
      await createMilestone(archivedId, 'Late', YESTERDAY);
      await prisma.notification.deleteMany({
        where: { projectId: archivedId },
      });
      await prisma.project.update({
        where: { id: archivedId },
        data: { isArchived: true, archivedAt: new Date() },
      });
      expect(await remind(archivedId)).toEqual({ created: 0, failed: 0 });

      // Inactive assignee, removed member and an inactive member.
      const projectId = await createProject('reminders-people');
      const inactiveId = await createUser('inactive');
      const removedId = await createUser('removed');
      await addMembers(projectId, [workerId, extraId, inactiveId, removedId]);
      await createTask(projectId, { assigneeId: inactiveId, dueDate: TODAY });
      await createTask(projectId, { assigneeId: removedId, dueDate: TODAY });
      await createMilestone(projectId, 'Late', YESTERDAY);
      await prisma.notification.deleteMany({ where: { projectId } });
      await prisma.user.update({
        where: { id: inactiveId },
        data: { isActive: false },
      });
      await prisma.projectMember.delete({
        where: { projectId_userId: { projectId, userId: removedId } },
      });

      const result = await remind(projectId);

      // Only the overdue notice, for the three active members.
      expect(result).toEqual({ created: 3, failed: 0 });
      expect(await notesOf(projectId, inactiveId)).toHaveLength(0);
      expect(await notesOf(projectId, removedId)).toHaveLength(0);
      const recipients = (
        await prisma.notification.findMany({
          where: { projectId },
          select: { userId: true },
        })
      ).map((row) => row.userId);
      expect(recipients.sort()).toEqual([pmId, workerId, extraId].sort());
    });

    it('logs a failing item and carries on with the rest', async () => {
      const projectId = await createProject('reminders-failing');
      await addMembers(projectId, [workerId, extraId]);
      const failing = await createTask(projectId, {
        title: 'Failing',
        dueDate: TODAY,
      });
      await createTask(projectId, {
        title: 'Fine',
        assigneeId: extraId,
        dueDate: TODAY,
      });
      await prisma.notification.deleteMany({ where: { projectId } });

      const original = notifications.createOnce.bind(notifications);
      vi.spyOn(notifications, 'createOnce').mockImplementation(
        async (key, ...rest) => {
          if (key === `deadline:task:${failing}:${TODAY}`) {
            throw new Error('boom');
          }
          return original(key, ...rest);
        },
      );

      expect(await remind(projectId)).toEqual({ created: 1, failed: 1 });
      expect(await notesOf(projectId, extraId)).toHaveLength(1);
      expect(await notesOf(projectId, workerId)).toHaveLength(0);
    });

    it('stops when the signal has fired', async () => {
      const projectId = await createProject('reminders-abort');
      await addMembers(projectId, [workerId]);
      await createTask(projectId, { dueDate: TODAY });
      await prisma.notification.deleteMany({ where: { projectId } });

      const controller = new AbortController();
      controller.abort();
      const result = await job.remindAll(controller.signal, {
        today: TODAY,
        projectIds: [projectId],
      });
      expect(result.created).toBe(0);
    });
  });

  describe('a failing listener', () => {
    it('does not fail a task or milestone request', async () => {
      const projectId = await createProject('listener');
      await addMembers(projectId, [workerId]);
      const milestoneId = await createMilestone(projectId, 'Listener');

      vi.spyOn(notifications, 'onTaskChanged').mockRejectedValue(
        new Error('listener down'),
      );
      vi.spyOn(notifications, 'onMilestoneChanged').mockRejectedValue(
        new Error('listener down'),
      );
      const taskId = await createTask(projectId, { milestoneId });
      await patchTask(taskId, { title: 'Still works' }).expect(200);
      await patchMilestone(milestoneId, {
        targetDate: addDays(TODAY, 30),
      }).expect(200);
      expect(await notesOf(projectId, workerId)).toHaveLength(0);
      vi.restoreAllMocks();

      // Even when the emitter itself rejects, the write stands.
      vi.spyOn(emitter, 'emitAsync').mockRejectedValue(new Error('emit down'));
      const second = await createTask(projectId, { title: 'Emitter down' });
      await patchStatus(second, 'IN_PROGRESS').expect(200);
      await patchMilestone(milestoneId, {
        targetDate: addDays(TODAY, 31),
      }).expect(200);
      await request(app.getHttpServer())
        .delete(`/tasks/${second}`)
        .set('Cookie', pmCookie)
        .set(CSRF)
        .expect(200);
      expect(
        await prisma.task.count({ where: { id: second, deletedAt: null } }),
      ).toBe(0);
    });
  });

  describe('GET /notifications', () => {
    it('returns link, and the newest 100 as a raw array', async () => {
      const projectId = await createProject('list');
      await addMembers(projectId, [workerId]);
      const taskId = await createTask(projectId);
      const base = Date.now() + 24 * 60 * 60 * 1000;
      await prisma.notification.createMany({
        data: Array.from({ length: 105 }, (_, index) => ({
          userId: workerId,
          projectId,
          type: 'BUDGET_ALERT' as const,
          title: 'Budget alert',
          message: `US21 list ${String(index).padStart(3, '0')}`,
          createdAt: new Date(base + index * 1000),
        })),
      });

      const response = await request(app.getHttpServer())
        .get('/notifications')
        .set('Cookie', workerCookie)
        .expect(200);

      const list = response.body as Array<Record<string, unknown>>;
      expect(Array.isArray(list)).toBe(true);
      expect(list).toHaveLength(100);
      expect(list[0].message).toBe('US21 list 104');
      expect(list[99].message).toBe('US21 list 005');
      expect(list[0]).toEqual({
        id: expect.any(String),
        type: 'BUDGET_ALERT',
        title: 'Budget alert',
        message: 'US21 list 104',
        projectId,
        projectName: `${PREFIX}list`,
        link: null,
        readAt: null,
        createdAt: expect.any(String),
      });

      // A new-type notification carries its link.
      await prisma.notification.deleteMany({
        where: { projectId, type: 'BUDGET_ALERT' },
      });
      const after = await request(app.getHttpServer())
        .get('/notifications')
        .set('Cookie', workerCookie)
        .expect(200);
      const assigned = (after.body as Array<Record<string, unknown>>).find(
        (item) => item.projectId === projectId,
      );
      expect(assigned).toMatchObject({
        type: 'TASK_ASSIGNED',
        link: `/projects/${projectId}/tasks/${taskId}`,
      });
    });
  });
});
