import {
  api,
  approvedMilestone,
  cleanupWorld,
  closeWorld,
  completeOpenTasks,
  createMilestone,
  createProject,
  createWorld,
  evaluateOnly,
  kindsOf,
  type Api,
  type StakeholderWorld,
} from './support/stakeholder-world.js';

describe('US13 approval races and the job (e2e)', () => {
  let world: StakeholderWorld;
  let client: Api;

  beforeAll(async () => {
    world = await createWorld();
    client = api(world.app);
    await cleanupWorld(world);
  }, 60_000);

  afterAll(async () => {
    if (world) {
      await closeWorld(world);
    }
  }, 30_000);

  describe('approval races and stale pages', () => {
    it('lets two Admins approve at once: one 200 and one 409', async () => {
      const projectId = await createProject(world, 'approve race');
      const milestoneId = await createMilestone(world, projectId, 'Race');
      const shared = await client
        .send('put', `/milestones/${milestoneId}/share`, world.pm.cookie, {})
        .expect(201);
      const body = { expectedUpdatedAt: shared.body.data.updatedAt };
      const path = `/milestone-shares/${milestoneId}/approve`;

      const responses = await Promise.all([
        client.send('post', path, world.admin.cookie, body),
        client.send('post', path, world.secondAdmin.cookie, body),
      ]);
      expect(responses.map((response) => response.status).sort()).toEqual([
        200, 409,
      ]);
      const loser = responses.find((response) => response.status === 409);
      expect(['SHARE_NOT_PENDING', 'SHARE_CHANGED']).toContain(
        loser?.body.code,
      );
      expect(await kindsOf(world, milestoneId)).toEqual(['SHARED']);
    });

    it('answers SHARE_CHANGED for a stale page and SHARE_NOT_PENDING for a decided share', async () => {
      const projectId = await createProject(world, 'stale');
      const milestoneId = await createMilestone(world, projectId, 'Stale');
      const first = await client
        .send('put', `/milestones/${milestoneId}/share`, world.pm.cookie, {})
        .expect(201);
      // The PM edits the details after the Admin opened the page.
      await client
        .send('put', `/milestones/${milestoneId}/share`, world.pm.cookie, {
          nextAction: 'A new plan',
        })
        .expect(200);

      const stale = await client
        .send(
          'post',
          `/milestone-shares/${milestoneId}/approve`,
          world.admin.cookie,
          {
            expectedUpdatedAt: first.body.data.updatedAt,
          },
        )
        .expect(409);
      expect(stale.body).toMatchObject({
        code: 'SHARE_CHANGED',
        message:
          'This milestone changed after you opened it. Reload it and check it again.',
      });
      const staleReject = await client
        .send(
          'post',
          `/milestone-shares/${milestoneId}/reject`,
          world.admin.cookie,
          {
            expectedUpdatedAt: first.body.data.updatedAt,
            reason: 'No.',
          },
        )
        .expect(409);
      expect(staleReject.body.code).toBe('SHARE_CHANGED');
      expect(await kindsOf(world, milestoneId)).toEqual([]);

      const current = await world.prisma.milestoneShare.findUniqueOrThrow({
        where: { milestoneId },
      });
      const approve = {
        expectedUpdatedAt: current.updatedAt.toISOString(),
      };
      await client
        .send(
          'post',
          `/milestone-shares/${milestoneId}/approve`,
          world.admin.cookie,
          approve,
        )
        .expect(200);
      const again = await client
        .send(
          'post',
          `/milestone-shares/${milestoneId}/approve`,
          world.admin.cookie,
          approve,
        )
        .expect(409);
      expect(again.body).toMatchObject({
        code: 'SHARE_NOT_PENDING',
        message: 'This milestone has already been approved or rejected.',
      });
    });

    it('keeps a PM edit and an Admin rejection apart when they race', async () => {
      const { milestoneId, updatedAt } = await approvedMilestone(
        world,
        'edit race',
      );
      const [edit, reject] = await Promise.all([
        client.send(
          'put',
          `/milestones/${milestoneId}/share`,
          world.pm.cookie,
          {
            nextAction: 'Racing edit',
          },
        ),
        client.send(
          'post',
          `/milestone-shares/${milestoneId}/reject`,
          world.admin.cookie,
          {
            expectedUpdatedAt: updatedAt,
            reason: 'Racing rejection.',
          },
        ),
      ]);
      expect([edit.status, reject.status].every((status) => status < 500)).toBe(
        true,
      );

      const share = await world.prisma.milestoneShare.findUniqueOrThrow({
        where: { milestoneId },
      });
      const kinds = await kindsOf(world, milestoneId);
      if (reject.status === 200) {
        // The rejection won. A later edit only sends the share back to pending.
        expect(share.status).not.toBe('APPROVED');
        expect(kinds).toEqual(['SHARED']);
      } else {
        // The edit won; the rejection saw a changed share.
        expect(reject.body.code).toBe('SHARE_CHANGED');
        expect(share.status).toBe('APPROVED');
        expect(kinds).toEqual(['SHARED', 'DETAILS_CHANGED']);
      }
    });

    it('does not publish after a rejection, and a rejected share cannot be rejected again', async () => {
      const { milestoneId } = await approvedMilestone(
        world,
        'reject then edit',
      );
      const share = await world.prisma.milestoneShare.findUniqueOrThrow({
        where: { milestoneId },
      });
      await client
        .send(
          'post',
          `/milestone-shares/${milestoneId}/reject`,
          world.admin.cookie,
          {
            expectedUpdatedAt: share.updatedAt.toISOString(),
            reason: 'Hold on.',
          },
        )
        .expect(200);
      const rejected = await world.prisma.milestoneShare.findUniqueOrThrow({
        where: { milestoneId },
      });
      const again = await client
        .send(
          'post',
          `/milestone-shares/${milestoneId}/reject`,
          world.admin.cookie,
          {
            expectedUpdatedAt: rejected.updatedAt.toISOString(),
            reason: 'Again.',
          },
        )
        .expect(409);
      expect(again.body.code).toBe('SHARE_NOT_PENDING');

      // The job skips a share that is no longer approved.
      await completeOpenTasks(world, milestoneId);
      await evaluateOnly(world, [milestoneId]);
      expect(await kindsOf(world, milestoneId)).toEqual(['SHARED']);
    });
  });

  describe('job', () => {
    it('publishes once after the tasks are completed, keeps updatedAt, and a second run publishes nothing', async () => {
      const { milestoneId } = await approvedMilestone(world, 'job complete', {
        completed: 0,
        open: 2,
      });
      const before = await world.prisma.milestoneShare.findUniqueOrThrow({
        where: { milestoneId },
      });
      expect(before).toMatchObject({ lastStatus: 'ON_TRACK', lastBand: 0 });

      // Nothing changed yet: the job publishes nothing.
      await evaluateOnly(world, [milestoneId]);
      expect(await kindsOf(world, milestoneId)).toEqual(['SHARED']);

      await completeOpenTasks(world, milestoneId);
      await evaluateOnly(world, [milestoneId]);
      expect(await kindsOf(world, milestoneId)).toEqual([
        'SHARED',
        'STATUS_CHANGED',
      ]);
      const after = await world.prisma.milestoneShare.findUniqueOrThrow({
        where: { milestoneId },
      });
      expect(after).toMatchObject({ lastStatus: 'COMPLETED', lastBand: 100 });
      expect(after.updatedAt.toISOString()).toBe(
        before.updatedAt.toISOString(),
      );

      const update = await world.prisma.progressUpdate.findFirstOrThrow({
        where: { milestoneId, kind: 'STATUS_CHANGED' },
      });
      expect(update.summary).toBe('job complete is complete.');

      await evaluateOnly(world, [milestoneId]);
      expect(await kindsOf(world, milestoneId)).toEqual([
        'SHARED',
        'STATUS_CHANGED',
      ]);
    });

    it('publishes PROGRESS for a higher band and stores a lower band without publishing', async () => {
      const { milestoneId, projectId } = await approvedMilestone(
        world,
        'job band',
        {
          completed: 0,
          open: 4,
        },
      );
      const tasks = await world.prisma.task.findMany({
        where: { milestoneId },
      });
      const complete = (ids: string[]) =>
        world.prisma.task.updateMany({
          where: { id: { in: ids } },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });
      const reopen = (ids: string[]) =>
        world.prisma.task.updateMany({
          where: { id: { in: ids } },
          data: { status: 'PENDING', completedAt: null },
        });

      await complete(tasks.slice(0, 2).map((task) => task.id));
      await evaluateOnly(world, [milestoneId]);
      expect(await kindsOf(world, milestoneId)).toEqual(['SHARED', 'PROGRESS']);

      await reopen(tasks.slice(0, 2).map((task) => task.id));
      await evaluateOnly(world, [milestoneId]);
      expect(await kindsOf(world, milestoneId)).toEqual(['SHARED', 'PROGRESS']);
      expect(
        (
          await world.prisma.milestoneShare.findUniqueOrThrow({
            where: { milestoneId },
          })
        ).lastBand,
      ).toBe(0);

      await complete(tasks.slice(0, 1).map((task) => task.id));
      await evaluateOnly(world, [milestoneId]);
      expect(await kindsOf(world, milestoneId)).toEqual([
        'SHARED',
        'PROGRESS',
        'PROGRESS',
      ]);
      const last = await world.prisma.progressUpdate.findFirstOrThrow({
        where: { milestoneId },
        orderBy: { createdAt: 'desc' },
      });
      expect(last.summary).toBe('job band is now 25% complete.');
      expect(last.projectId).toBe(projectId);
    });

    it('publishes once when two evaluations run at the same time', async () => {
      const { milestoneId } = await approvedMilestone(world, 'job concurrent', {
        completed: 0,
        open: 1,
      });
      await completeOpenTasks(world, milestoneId);
      const results = await Promise.all([
        world.publisher.evaluate(milestoneId),
        world.publisher.evaluate(milestoneId),
        world.publisher.evaluate(milestoneId),
      ]);
      expect(results.filter((kind) => kind !== null)).toEqual([
        'STATUS_CHANGED',
      ]);
      expect(await kindsOf(world, milestoneId)).toEqual([
        'SHARED',
        'STATUS_CHANGED',
      ]);
    });

    it('does not break a decision made from a page opened before a job run', async () => {
      const { milestoneId, updatedAt } = await approvedMilestone(
        world,
        'job stale',
        {
          completed: 0,
          open: 1,
        },
      );
      await completeOpenTasks(world, milestoneId);
      await evaluateOnly(world, [milestoneId]);
      expect(await kindsOf(world, milestoneId)).toEqual([
        'SHARED',
        'STATUS_CHANGED',
      ]);

      // The page was opened at approval; the job did not move `updatedAt`.
      const rejected = await client
        .send(
          'post',
          `/milestone-shares/${milestoneId}/reject`,
          world.admin.cookie,
          {
            expectedUpdatedAt: updatedAt,
            reason: 'Taking it down.',
          },
        )
        .expect(200);
      expect(rejected.body.message).toBe(
        'Milestone taken off the public page.',
      );
    });

    it('skips archived projects, logs failures by id and error name, and stops on abort', async () => {
      const first = await approvedMilestone(world, 'job fail one', {
        completed: 0,
        open: 1,
      });
      const second = await approvedMilestone(world, 'job fail two', {
        completed: 0,
        open: 1,
      });
      const archived = await approvedMilestone(world, 'job archived', {
        completed: 0,
        open: 1,
      });
      for (const id of [
        first.milestoneId,
        second.milestoneId,
        archived.milestoneId,
      ]) {
        await completeOpenTasks(world, id);
      }
      await client
        .send('delete', `/projects/${archived.projectId}`, world.pm.cookie)
        .expect(200);

      // One failing milestone does not stop the rest.
      await evaluateOnly(
        world,
        [first.milestoneId, second.milestoneId, archived.milestoneId],
        undefined,
        first.milestoneId,
      );
      expect(await kindsOf(world, first.milestoneId)).toEqual(['SHARED']);
      expect(await kindsOf(world, second.milestoneId)).toEqual([
        'SHARED',
        'STATUS_CHANGED',
      ]);
      expect(await kindsOf(world, archived.milestoneId)).toEqual(['SHARED']);

      const controller = new AbortController();
      controller.abort();
      await evaluateOnly(world, [first.milestoneId], controller.signal);
      expect(await kindsOf(world, first.milestoneId)).toEqual(['SHARED']);

      await evaluateOnly(world, [first.milestoneId]);
      expect(await kindsOf(world, first.milestoneId)).toEqual([
        'SHARED',
        'STATUS_CHANGED',
      ]);
    });
  });
});
