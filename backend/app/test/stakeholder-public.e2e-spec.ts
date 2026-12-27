import {
  api,
  approvedMilestone,
  cleanupWorld,
  closeWorld,
  createMilestone,
  createProject,
  createWorld,
  kindsOf,
  PREFIX,
  publicProjects,
  shareAndApprove,
  TODAY,
  type Api,
  type PublicProject,
  type StakeholderWorld,
} from './support/stakeholder-world.js';

describe('US13 public updates page (e2e)', () => {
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

  describe('public page', () => {
    it('shows an approved milestone with its SHARED update, and hides the rest', async () => {
      const shown = await approvedMilestone(world, 'page shown', {
        completed: 1,
        open: 3,
      });
      const pendingProject = await createProject(world, 'page pending');
      const pendingMilestone = await createMilestone(
        world,
        pendingProject,
        'Pending',
      );
      await client
        .send(
          'put',
          `/milestones/${pendingMilestone}/share`,
          world.pm.cookie,
          {},
        )
        .expect(201);

      const projects = await publicProjects(world);
      expect(projects.has(`${PREFIX}page pending`)).toBe(false);
      const project = projects.get(`${PREFIX}page shown`);
      expect(project).toBeDefined();
      expect(project?.milestones).toEqual([
        {
          milestoneId: shown.milestoneId,
          name: 'page shown',
          targetDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          completionPercent: 25,
          status: 'ON_TRACK',
          nextAction: expect.stringMatching(
            /^Finish the remaining 3 tasks by /,
          ),
          responsibleName: world.pm.fullName,
        },
      ]);
      expect(project?.updates).toHaveLength(1);
      expect(project?.updates[0]).toEqual({
        id: expect.any(String),
        projectId: shown.projectId,
        projectName: `${PREFIX}page shown`,
        milestoneName: 'page shown',
        kind: 'SHARED',
        status: 'ON_TRACK',
        completionPercent: 25,
        targetDate: expect.any(String),
        nextAction: expect.any(String),
        responsibleName: world.pm.fullName,
        summary: expect.stringMatching(
          /^page shown is now on the public page: 25% complete, on track, due \d{2} \w{3} \d{4}\.$/,
        ),
        isPinned: false,
        publishedAt: expect.any(String),
      });
    });

    it('hides rejected, withdrawn and archived items, and shows a restored project again', async () => {
      const rejected = await approvedMilestone(world, 'hide rejected');
      const withdrawn = await approvedMilestone(world, 'hide withdrawn');
      const archived = await approvedMilestone(world, 'hide archived');

      const reject = await client
        .send(
          'post',
          `/milestone-shares/${rejected.milestoneId}/reject`,
          world.admin.cookie,
          { expectedUpdatedAt: rejected.updatedAt, reason: 'Not yet.' },
        )
        .expect(200);
      expect(reject.body.message).toBe('Milestone taken off the public page.');
      await client
        .send(
          'delete',
          `/milestones/${withdrawn.milestoneId}/share`,
          world.pm.cookie,
        )
        .expect(200);
      await client
        .send('delete', `/projects/${archived.projectId}`, world.pm.cookie)
        .expect(200);

      let projects = await publicProjects(world);
      expect(projects.has(`${PREFIX}hide rejected`)).toBe(false);
      expect(projects.has(`${PREFIX}hide withdrawn`)).toBe(false);
      expect(projects.has(`${PREFIX}hide archived`)).toBe(false);

      await client
        .send(
          'post',
          `/projects/${archived.projectId}/restore`,
          world.pm.cookie,
        )
        .expect(201);
      projects = await publicProjects(world);
      expect(projects.get(`${PREFIX}hide archived`)?.updates).toHaveLength(1);

      // Approved again: the history comes back, followed by a new SHARED update.
      const again = await client
        .send(
          'put',
          `/milestones/${rejected.milestoneId}/share`,
          world.pm.cookie,
          {},
        )
        .expect(200);
      await client
        .send(
          'post',
          `/milestone-shares/${rejected.milestoneId}/approve`,
          world.admin.cookie,
          { expectedUpdatedAt: again.body.data.updatedAt },
        )
        .expect(200);
      expect(await kindsOf(world, rejected.milestoneId)).toEqual([
        'SHARED',
        'SHARED',
      ]);
      projects = await publicProjects(world);
      expect(projects.get(`${PREFIX}hide rejected`)?.updates).toHaveLength(2);
    });

    it('shows only the approved milestone and its updates when siblings were rejected or withdrawn', async () => {
      const projectId = await createProject(world, 'siblings');
      const approved = await createMilestone(world, projectId, 'Sibling A', 20);
      const rejected = await createMilestone(world, projectId, 'Sibling B', 21);
      const withdrawn = await createMilestone(
        world,
        projectId,
        'Sibling C',
        22,
      );
      const rejectedShare = await shareAndApprove(world, rejected);
      await shareAndApprove(world, approved);
      await shareAndApprove(world, withdrawn);

      await client
        .send(
          'post',
          `/milestone-shares/${rejected}/reject`,
          world.admin.cookie,
          {
            expectedUpdatedAt: rejectedShare.updatedAt,
            reason: 'Not this one.',
          },
        )
        .expect(200);
      await client
        .send('delete', `/milestones/${withdrawn}/share`, world.pm.cookie)
        .expect(200);
      // Their updates are still in the database, only hidden.
      expect(await kindsOf(world, rejected)).toEqual(['SHARED']);
      expect(await kindsOf(world, withdrawn)).toEqual(['SHARED']);

      const project = (await publicProjects(world)).get(`${PREFIX}siblings`);
      expect(project?.milestones.map((item) => item.name)).toEqual([
        'Sibling A',
      ]);
      expect(project?.updates).toHaveLength(1);
      expect(project?.updates[0]).toMatchObject({
        milestoneName: 'Sibling A',
        kind: 'SHARED',
      });

      const adminList = await client
        .get(`/progress-updates?projectId=${projectId}`, world.admin.cookie)
        .expect(200);
      expect(
        adminList.body.data.map(
          (item: { milestoneId: string }) => item.milestoneId,
        ),
      ).toEqual([approved]);
    });

    it('answers the same body with and without a cookie, with the public cache header', async () => {
      await approvedMilestone(world, 'page cookie');
      const anonymous = await client
        .get('/public/progress-updates')
        .expect(200);
      const signedIn = await client
        .get('/public/progress-updates', world.admin.cookie)
        .expect(200);

      expect(anonymous.headers['cache-control']).toBe('public, max-age=60');
      expect(signedIn.headers['cache-control']).toBe('public, max-age=60');
      const strip = (body: { data: { generatedAt: string } }) => ({
        ...body.data,
        generatedAt: 'x',
      });
      expect(strip(signedIn.body)).toEqual(strip(anonymous.body));
      expect(anonymous.body.data).toMatchObject({
        refreshSeconds: 300,
        today: TODAY,
      });
      expect(Object.keys(anonymous.body.data).sort()).toEqual(
        ['generatedAt', 'pinned', 'projects', 'refreshSeconds', 'today'].sort(),
      );

      // A signed-in route is never cacheable.
      const signedInRoute = await client
        .get('/milestone-shares', world.admin.cookie)
        .expect(200);
      expect(String(signedInRoute.headers['cache-control'] ?? '')).not.toMatch(
        /public/,
      );
    });

    it('reads task counts for all projects in one grouped query', async () => {
      for (const name of ['count one', 'count two', 'count three']) {
        await approvedMilestone(world, name, { completed: 1, open: 1 });
      }
      const spy = vi.spyOn(world.prisma.task, 'groupBy');
      try {
        await client.get('/public/progress-updates').expect(200);
        expect(spy).toHaveBeenCalledTimes(1);
      } finally {
        spy.mockRestore();
      }
    });

    it('never shows emails or user ids, and returns markup as plain text', async () => {
      const projectId = await createProject(world, 'page markup');
      const milestoneId = await createMilestone(
        world,
        projectId,
        '<script>alert(1)</script>',
      );
      await shareAndApprove(world, milestoneId, {
        nextAction: '<img src=x onerror=alert(1)>',
        responsibleId: world.worker.id,
      });

      const response = await client.get('/public/progress-updates').expect(200);
      expect(response.headers['content-type']).toMatch(/application\/json/);
      const raw = JSON.stringify(response.body);
      expect(raw).toContain('<script>alert(1)</script>');
      for (const secret of [
        world.pm.id,
        world.worker.id,
        world.admin.id,
        'pm@rafconsult.test',
        'worker@rafconsult.test',
        '@rafconsult.test',
        'pinnedBy',
        'requestedBy',
        'decidedBy',
      ]) {
        expect(raw).not.toContain(secret);
      }
      const project = (await publicProjects(world)).get(`${PREFIX}page markup`);
      expect(project?.milestones[0]).toMatchObject({
        name: '<script>alert(1)</script>',
        nextAction: '<img src=x onerror=alert(1)>',
        responsibleName: world.worker.fullName,
      });
    });

    it('falls back to the owner when the responsible person left the project or is inactive', async () => {
      const projectId = await createProject(world, 'page responsible');
      const milestoneId = await createMilestone(world, projectId, 'Resolved');
      await shareAndApprove(world, milestoneId, {
        responsibleId: world.worker.id,
      });
      expect(
        (await publicProjects(world)).get(`${PREFIX}page responsible`)
          ?.milestones[0],
      ).toMatchObject({ responsibleName: world.worker.fullName });

      await world.prisma.projectMember.delete({
        where: { projectId_userId: { projectId, userId: world.worker.id } },
      });
      expect(
        (await publicProjects(world)).get(`${PREFIX}page responsible`)
          ?.milestones[0],
      ).toMatchObject({ responsibleName: world.pm.fullName });

      await world.prisma.projectMember.create({
        data: { projectId, userId: world.worker.id, role: 'MEMBER' },
      });
      await world.prisma.user.update({
        where: { id: world.worker.id },
        data: { isActive: false },
      });
      try {
        expect(
          (await publicProjects(world)).get(`${PREFIX}page responsible`)
            ?.milestones[0],
        ).toMatchObject({ responsibleName: world.pm.fullName });
      } finally {
        await world.prisma.user.update({
          where: { id: world.worker.id },
          data: { isActive: true },
        });
      }
    });

    it('orders projects RED, YELLOW, GREEN before capping, and caps milestones and updates', async () => {
      const red = await createProject(world, 'zz red');
      const redMilestone = await createMilestone(world, red, 'Late', -5);
      await shareAndApprove(world, redMilestone);
      const yellow = await createProject(world, 'yy yellow');
      await shareAndApprove(
        world,
        await createMilestone(world, yellow, 'Soon', 2),
      );
      const green = await createProject(world, 'aa green');
      await shareAndApprove(
        world,
        await createMilestone(world, green, 'Later', 40),
      );

      const response = await client.get('/public/progress-updates').expect(200);
      const ours = (response.body.data.projects as PublicProject[]).filter(
        (project) => project.name.startsWith(PREFIX),
      );
      const names = ours
        .filter((project) => /zz red|yy yellow|aa green/.test(project.name))
        .map((project) => [project.name, project.health]);
      expect(names).toEqual([
        [`${PREFIX}zz red`, 'RED'],
        [`${PREFIX}yy yellow`, 'YELLOW'],
        [`${PREFIX}aa green`, 'GREEN'],
      ]);

      // Caps: 21 approved milestones and 12 updates in one project.
      const crowded = await createProject(world, 'zz crowded');
      const milestoneIds: string[] = [];
      for (let index = 0; index < 21; index += 1) {
        milestoneIds.push(
          await createMilestone(world, crowded, `Cap ${index}`, 50 + index),
        );
      }
      await world.prisma.milestoneShare.createMany({
        data: milestoneIds.map((milestoneId) => ({
          milestoneId,
          projectId: crowded,
          status: 'APPROVED' as const,
          requestedBy: world.pm.id,
          requestedByName: world.pm.fullName,
          requestedAt: new Date(),
          lastStatus: 'ON_TRACK' as const,
          lastBand: 0,
        })),
      });
      await world.prisma.progressUpdate.createMany({
        data: Array.from({ length: 12 }, (_, index) => ({
          projectId: crowded,
          milestoneId: milestoneIds[0],
          kind: 'PROGRESS' as const,
          milestoneName: 'Cap 0',
          status: 'ON_TRACK' as const,
          completionPercent: 0,
          targetDate: new Date(`${TODAY}T00:00:00.000Z`),
          nextAction: 'Keep going.',
          responsibleName: world.pm.fullName,
          summary: `Update ${index}`,
          createdAt: new Date(Date.now() - index * 1000),
        })),
      });
      const crowdedProject = (await publicProjects(world)).get(
        `${PREFIX}zz crowded`,
      );
      expect(crowdedProject?.milestones).toHaveLength(20);
      expect(crowdedProject?.milestones[0]).toMatchObject({ name: 'Cap 0' });
      expect(crowdedProject?.updates).toHaveLength(10);
      expect(crowdedProject?.updates[0]).toMatchObject({ summary: 'Update 0' });
    });
  });
});
