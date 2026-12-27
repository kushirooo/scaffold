import {
  api,
  approvedMilestone,
  cleanupWorld,
  closeWorld,
  createWorld,
  type Api,
  type StakeholderWorld,
} from './support/stakeholder-world.js';

describe('US13 pins (e2e)', () => {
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

  describe('pins', () => {
    /** Four approved milestones, each with its SHARED update. */
    async function fourUpdates(): Promise<
      Array<{ milestoneId: string; updateId: string }>
    > {
      const result: Array<{ milestoneId: string; updateId: string }> = [];
      for (const name of ['one', 'two', 'three', 'four']) {
        const { milestoneId } = await approvedMilestone(world, `pin ${name}`);
        const update = await world.prisma.progressUpdate.findFirstOrThrow({
          where: { milestoneId },
        });
        result.push({ milestoneId, updateId: update.id });
      }
      return result;
    }

    const pin = (updateId: string, cookie = world.admin.cookie) =>
      client.send('post', `/progress-updates/${updateId}/pin`, cookie);

    it('pins at most 3, treats a second pin as a no-op, and unpins', async () => {
      await world.prisma.progressUpdate.updateMany({
        where: { pinnedAt: { not: null } },
        data: { pinnedAt: null, pinnedBy: null, pinnedByName: null },
      });
      const [one, two, three, four] = await fourUpdates();

      const pinned = await pin(one.updateId).expect(200);
      expect(pinned.body.message).toBe('Update pinned.');
      expect(pinned.body.data).toMatchObject({
        id: one.updateId,
        isPinned: true,
        pinnedByName: world.admin.fullName,
      });
      const pinnedAt = pinned.body.data.pinnedAt as string;
      const repeat = await pin(one.updateId).expect(200);
      expect(repeat.body.data.pinnedAt).toBe(pinnedAt);

      await pin(two.updateId).expect(200);
      await pin(three.updateId).expect(200);
      const tooMany = await pin(four.updateId).expect(409);
      expect(tooMany.body).toMatchObject({
        code: 'TOO_MANY_PINNED',
        message: 'You can pin at most 3 updates. Unpin one first.',
      });
      // Pinning an already pinned update still works at the limit.
      await pin(two.updateId).expect(200);

      const page = await client.get('/public/progress-updates').expect(200);
      expect(
        page.body.data.pinned.map((item: { id: string }) => item.id),
      ).toEqual([three.updateId, two.updateId, one.updateId]);
      expect(page.body.data.pinned[0]).toMatchObject({ isPinned: true });
      expect(page.body.data.pinned[0]).not.toHaveProperty('pinnedAt');
      expect(page.body.data.pinned[0]).not.toHaveProperty('milestoneId');

      const unpinned = await client
        .send(
          'delete',
          `/progress-updates/${one.updateId}/pin`,
          world.admin.cookie,
        )
        .expect(200);
      expect(unpinned.body).toMatchObject({
        message: 'Update unpinned.',
        data: { isPinned: false, pinnedAt: null, pinnedByName: null },
      });
      await pin(four.updateId).expect(200);
    });

    it('unpins on reject and on withdraw, and frees the slot', async () => {
      await world.prisma.progressUpdate.updateMany({
        where: { pinnedAt: { not: null } },
        data: { pinnedAt: null, pinnedBy: null, pinnedByName: null },
      });
      const [one, two, three, four] = await fourUpdates();
      for (const item of [one, two, three]) {
        await pin(item.updateId).expect(200);
      }
      await pin(four.updateId).expect(409);

      const share = await world.prisma.milestoneShare.findUniqueOrThrow({
        where: { milestoneId: one.milestoneId },
      });
      await client
        .send(
          'post',
          `/milestone-shares/${one.milestoneId}/reject`,
          world.admin.cookie,
          {
            expectedUpdatedAt: share.updatedAt.toISOString(),
            reason: 'Off the page.',
          },
        )
        .expect(200);
      expect(
        (
          await world.prisma.progressUpdate.findUniqueOrThrow({
            where: { id: one.updateId },
          })
        ).pinnedAt,
      ).toBeNull();
      // The hidden update cannot be pinned.
      expect((await pin(one.updateId)).status).toBe(404);
      await pin(four.updateId).expect(200);

      await client
        .send('delete', `/milestones/${two.milestoneId}/share`, world.pm.cookie)
        .expect(200);
      expect(
        (
          await world.prisma.progressUpdate.findUniqueOrThrow({
            where: { id: two.updateId },
          })
        ).pinnedAt,
      ).toBeNull();
    });

    it('counts only publicly visible pins, and pins nothing that is hidden', async () => {
      await world.prisma.progressUpdate.updateMany({
        where: { pinnedAt: { not: null } },
        data: { pinnedAt: null, pinnedBy: null, pinnedByName: null },
      });
      const [one, two, three, four] = await fourUpdates();
      for (const item of [one, two, three]) {
        await pin(item.updateId).expect(200);
      }
      // An archived project's pin is hidden, so it does not use a slot.
      const owner = await world.prisma.progressUpdate.findUniqueOrThrow({
        where: { id: one.updateId },
      });
      await client
        .send('delete', `/projects/${owner.projectId}`, world.pm.cookie)
        .expect(200);
      await pin(four.updateId).expect(200);
      expect((await pin(one.updateId)).status).toBe(404);
      await client
        .send('post', `/projects/${owner.projectId}/restore`, world.pm.cookie)
        .expect(201);
    });

    it('shows a pinned update in both the pinned list and its project\u2019s updates', async () => {
      await world.prisma.progressUpdate.updateMany({
        where: { pinnedAt: { not: null } },
        data: { pinnedAt: null, pinnedBy: null, pinnedByName: null },
      });
      const { projectId, milestoneId } = await approvedMilestone(
        world,
        'pin both',
      );
      const update = await world.prisma.progressUpdate.findFirstOrThrow({
        where: { milestoneId },
      });
      await client
        .send('post', `/progress-updates/${update.id}/pin`, world.admin.cookie)
        .expect(200);

      const page = await client.get('/public/progress-updates').expect(200);
      const pinned = (page.body.data.pinned as Array<{ id: string }>).find(
        (item) => item.id === update.id,
      );
      expect(pinned).toMatchObject({ id: update.id, isPinned: true });
      const project = (
        page.body.data.projects as Array<{
          projectId: string;
          updates: Array<{ id: string; isPinned: boolean }>;
        }>
      ).find((item) => item.projectId === projectId);
      expect(project?.updates).toEqual([
        expect.objectContaining({ id: update.id, isPinned: true }),
      ]);
    });

    it('lists only public updates, newest first, and filters by project', async () => {
      const { projectId, milestoneId } = await approvedMilestone(
        world,
        'pin list',
      );
      const other = await approvedMilestone(world, 'pin list hidden');
      await client
        .send(
          'delete',
          `/milestones/${other.milestoneId}/share`,
          world.pm.cookie,
        )
        .expect(200);

      const list = await client
        .get(`/progress-updates?projectId=${projectId}`, world.admin.cookie)
        .expect(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0]).toMatchObject({
        projectId,
        milestoneId,
        kind: 'SHARED',
        isPinned: false,
        pinnedAt: null,
        pinnedByName: null,
      });
      const hidden = await client
        .get(
          `/progress-updates?projectId=${other.projectId}`,
          world.admin.cookie,
        )
        .expect(200);
      expect(hidden.body.data).toEqual([]);
    });
  });
});
