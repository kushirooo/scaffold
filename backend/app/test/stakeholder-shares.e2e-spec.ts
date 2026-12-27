import {
  addTasks,
  api,
  cleanupWorld,
  closeWorld,
  createMilestone,
  createProject,
  createWorld,
  shareAndApprove,
  type Api,
  type StakeholderWorld,
} from './support/stakeholder-world.js';

describe('US13 share lifecycle (e2e)', () => {
  let world: StakeholderWorld;
  let client: Api;
  let projectId: string;

  /** A fresh milestone of the main project. */
  const milestone = (name: string, days = 30) =>
    createMilestone(world, projectId, name, days);

  beforeAll(async () => {
    world = await createWorld();
    client = api(world.app);
    await cleanupWorld(world);
    projectId = await createProject(world, 'shares');
  }, 60_000);

  afterAll(async () => {
    if (world) {
      await closeWorld(world);
    }
  }, 30_000);

  describe('PUT /milestones/:id/share', () => {
    it('creates with 201, then updates with 200; omitted fields are null', async () => {
      const milestoneId = await milestone('put lifecycle');
      const path = `/milestones/${milestoneId}/share`;

      const created = await client
        .send('put', path, world.pm.cookie, {
          nextAction: '  Pour the slab  ',
          responsibleId: world.worker.id,
        })
        .expect(201);
      expect(created.body.message).toBe(
        'Milestone sent to an admin for approval.',
      );
      expect(created.body.data).toMatchObject({
        milestoneId,
        projectId,
        status: 'PENDING',
        nextAction: 'Pour the slab',
        resolvedNextAction: 'Pour the slab',
        responsibleId: world.worker.id,
        responsibleName: world.worker.fullName,
        requestedByName: world.pm.fullName,
        decidedByName: null,
        rejectionReason: null,
      });

      const again = await client
        .send('put', path, world.pm.cookie, {})
        .expect(200);
      expect(again.body.message).toBe('Sharing details updated.');
      expect(again.body.data).toMatchObject({
        status: 'PENDING',
        nextAction: null,
        responsibleId: null,
        responsibleName: world.pm.fullName,
        resolvedNextAction: 'Work on this milestone has not started yet.',
      });
      expect(again.body.data.updatedAt).not.toBe(created.body.data.updatedAt);

      // Nothing changed: nothing is written, so `updatedAt` stays.
      const same = await client
        .send('put', path, world.pm.cookie, {})
        .expect(200);
      expect(same.body.data.updatedAt).toBe(again.body.data.updatedAt);
    });

    it('sends a rejected share back to pending and clears the decision', async () => {
      const milestoneId = await milestone('put rejected');
      const path = `/milestones/${milestoneId}/share`;
      const shared = await client
        .send('put', path, world.pm.cookie, {})
        .expect(201);
      const rejected = await client
        .send(
          'post',
          `/milestone-shares/${milestoneId}/reject`,
          world.admin.cookie,
          {
            expectedUpdatedAt: shared.body.data.updatedAt,
            reason: 'Wait for the client.',
          },
        )
        .expect(200);
      expect(rejected.body.message).toBe('Milestone rejected.');
      expect(rejected.body.data).toMatchObject({
        status: 'REJECTED',
        rejectionReason: 'Wait for the client.',
        decidedByName: world.admin.fullName,
      });

      const again = await client
        .send('put', path, world.pm.cookie, {})
        .expect(200);
      expect(again.body.message).toBe(
        'Milestone sent to an admin for approval.',
      );
      expect(again.body.data).toMatchObject({
        status: 'PENDING',
        rejectionReason: null,
        decidedByName: null,
        decidedAt: null,
      });
    });

    it('keeps an approved share approved and publishes a details change at once', async () => {
      const milestoneId = await milestone('put approved');
      const path = `/milestones/${milestoneId}/share`;
      await shareAndApprove(world, milestoneId);

      const edited = await client
        .send('put', path, world.pm.cookie, {
          nextAction: 'Pour the slab for Block A',
          responsibleId: world.worker.id,
        })
        .expect(200);
      expect(edited.body.message).toBe('Public details updated.');
      expect(edited.body.data.status).toBe('APPROVED');

      const published = await world.prisma.progressUpdate.findMany({
        where: { milestoneId },
        orderBy: { createdAt: 'asc' },
      });
      expect(published.map((update) => update.kind)).toEqual([
        'SHARED',
        'DETAILS_CHANGED',
      ]);
      expect(published[1].summary).toBe(
        `Next step for ${published[1].milestoneName}: Pour the slab for Block A. Responsible: ${world.worker.fullName}.`,
      );

      // The same details again publish nothing and change nothing.
      const same = await client
        .send('put', path, world.pm.cookie, {
          nextAction: 'Pour the slab for Block A',
          responsibleId: world.worker.id,
        })
        .expect(200);
      expect(same.body.data.updatedAt).toBe(edited.body.data.updatedAt);
      expect(
        await world.prisma.progressUpdate.count({ where: { milestoneId } }),
      ).toBe(2);
    });

    it('also evaluates the status and band after a details edit', async () => {
      const milestoneId = await milestone('put evaluates', 20);
      await addTasks(world, projectId, milestoneId, { completed: 0, open: 2 });
      await shareAndApprove(world, milestoneId);
      await world.prisma.task.updateMany({
        where: { milestoneId },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });

      await client
        .send('put', `/milestones/${milestoneId}/share`, world.pm.cookie, {
          nextAction: 'Hand over the site',
        })
        .expect(200);
      const kinds = (
        await world.prisma.progressUpdate.findMany({
          where: { milestoneId },
          orderBy: { createdAt: 'asc' },
        })
      ).map((update) => update.kind);
      expect(kinds).toEqual(['SHARED', 'DETAILS_CHANGED', 'STATUS_CHANGED']);
      const share = await world.prisma.milestoneShare.findUniqueOrThrow({
        where: { milestoneId },
      });
      expect(share).toMatchObject({ lastStatus: 'COMPLETED', lastBand: 100 });
    });

    it('answers two first PUTs at once without an error', async () => {
      const milestoneId = await milestone('put race');
      const path = `/milestones/${milestoneId}/share`;
      const responses = await Promise.all([
        client.send('put', path, world.pm.cookie, { nextAction: 'First' }),
        client.send('put', path, world.pm.cookie, { nextAction: 'Second' }),
      ]);
      expect(responses.map((response) => response.status).sort()).toEqual([
        200, 201,
      ]);
      expect(
        await world.prisma.milestoneShare.count({ where: { milestoneId } }),
      ).toBe(1);
    });
  });

  describe('withdraw, list and queue', () => {
    it('withdraws a share whatever its status, and then answers 404', async () => {
      const milestoneId = await milestone('withdraw');
      await shareAndApprove(world, milestoneId);
      const path = `/milestones/${milestoneId}/share`;

      const done = await client
        .send('delete', path, world.pm.cookie)
        .expect(200);
      expect(done.body).toEqual({
        message: 'Milestone removed from the public page.',
        data: { milestoneId },
      });
      const gone = await client
        .send('delete', path, world.pm.cookie)
        .expect(404);
      expect(gone.body.code).toBe('NOT_FOUND');
      // The updates stay in the database; they are only hidden.
      expect(
        await world.prisma.progressUpdate.count({ where: { milestoneId } }),
      ).toBe(1);
    });

    it('lists a project\u2019s shares by target date, with current values', async () => {
      const listProject = await createProject(world, 'list');
      const later = await createMilestone(world, listProject, 'Later', 40);
      const sooner = await createMilestone(world, listProject, 'Sooner', 2);
      await addTasks(world, listProject, sooner, { completed: 1, open: 2 });
      for (const id of [later, sooner]) {
        await client
          .send('put', `/milestones/${id}/share`, world.pm.cookie, {})
          .expect(201);
      }

      const list = await client
        .get(`/projects/${listProject}/milestone-shares`, world.pm.cookie)
        .expect(200);
      expect(
        list.body.data.map(
          (item: { milestoneName: string }) => item.milestoneName,
        ),
      ).toEqual(['Sooner', 'Later']);
      expect(list.body.data[0]).toMatchObject({
        publicStatus: 'AT_RISK',
        completionPercent: 33,
        resolvedNextAction: expect.stringMatching(
          /^Finish the remaining 2 tasks by \d{2} \w{3} \d{4}\.$/,
        ),
      });
    });

    it('keeps a pending share in place when the PM edits it', async () => {
      const queueProject = await createProject(world, 'queue edit');
      const first = await createMilestone(world, queueProject, 'Edit one');
      const second = await createMilestone(world, queueProject, 'Edit two');
      for (const id of [first, second]) {
        await client
          .send('put', `/milestones/${id}/share`, world.pm.cookie, {})
          .expect(201);
      }
      const order = async (): Promise<string[]> => {
        const queue = await client
          .get('/milestone-shares', world.admin.cookie)
          .expect(200);
        return (queue.body.data as Array<{ milestoneId: string }>)
          .map((item) => item.milestoneId)
          .filter((id) => id === first || id === second);
      };
      expect(await order()).toEqual([first, second]);

      // The edit moves `updatedAt`, but the queue goes by when it was requested.
      const edited = await client
        .send('put', `/milestones/${first}/share`, world.pm.cookie, {
          nextAction: 'Changed my mind',
        })
        .expect(200);
      const stamp = await world.prisma.milestoneShare.findMany({
        where: { milestoneId: { in: [first, second] } },
        select: { milestoneId: true, updatedAt: true, requestedAt: true },
      });
      const firstRow = stamp.find((row) => row.milestoneId === first);
      const secondRow = stamp.find((row) => row.milestoneId === second);
      expect(firstRow?.updatedAt.getTime()).toBeGreaterThan(
        secondRow?.updatedAt.getTime() ?? 0,
      );
      expect(edited.body.data.status).toBe('PENDING');
      expect(await order()).toEqual([first, second]);
    });

    it('queues by status, oldest pending first, and leaves out archived projects', async () => {
      const queueProject = await createProject(world, 'queue');
      const first = await createMilestone(world, queueProject, 'Queue one');
      const second = await createMilestone(world, queueProject, 'Queue two');
      for (const id of [first, second]) {
        await client
          .send('put', `/milestones/${id}/share`, world.pm.cookie, {})
          .expect(201);
      }
      const ours = (body: { data: Array<{ milestoneId: string }> }) =>
        body.data
          .map((item) => item.milestoneId)
          .filter((id) => id === first || id === second);

      const pending = await client
        .get('/milestone-shares', world.admin.cookie)
        .expect(200);
      expect(ours(pending.body)).toEqual([first, second]);
      expect(pending.body.data[0]).toHaveProperty('projectName');
      expect(pending.body.data[0]).toHaveProperty('ownerName');

      await client
        .send('delete', `/projects/${queueProject}`, world.pm.cookie)
        .expect(200);
      const hidden = await client
        .get('/milestone-shares', world.admin.cookie)
        .expect(200);
      expect(ours(hidden.body)).toEqual([]);
      await client
        .send('post', `/projects/${queueProject}/restore`, world.pm.cookie)
        .expect(201);
      const back = await client
        .get('/milestone-shares', world.admin.cookie)
        .expect(200);
      expect(ours(back.body)).toEqual([first, second]);

      const approved = await client
        .get('/milestone-shares?status=APPROVED', world.admin.cookie)
        .expect(200);
      expect(ours(approved.body)).toEqual([]);
    });

    it('treats an archived project as missing on every signed-in route', async () => {
      const archived = await createProject(world, 'archived routes');
      const milestoneId = await createMilestone(world, archived, 'Archived');
      const shared = await client
        .send('put', `/milestones/${milestoneId}/share`, world.pm.cookie, {})
        .expect(201);
      await client
        .send('delete', `/projects/${archived}`, world.pm.cookie)
        .expect(200);

      for (const call of [
        () =>
          client.get(`/projects/${archived}/milestone-shares`, world.pm.cookie),
        () =>
          client.send(
            'put',
            `/milestones/${milestoneId}/share`,
            world.pm.cookie,
            {},
          ),
        () =>
          client.send(
            'delete',
            `/milestones/${milestoneId}/share`,
            world.pm.cookie,
          ),
        () =>
          client.send(
            'post',
            `/milestone-shares/${milestoneId}/approve`,
            world.admin.cookie,
            { expectedUpdatedAt: shared.body.data.updatedAt },
          ),
        () =>
          client.send(
            'post',
            `/milestone-shares/${milestoneId}/reject`,
            world.admin.cookie,
            { expectedUpdatedAt: shared.body.data.updatedAt, reason: 'No.' },
          ),
      ]) {
        const response = await call();
        expect(response.status).toBe(404);
        expect(response.body.code).toBe('NOT_FOUND');
      }
    });
  });
});
