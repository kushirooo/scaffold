import { randomUUID } from 'node:crypto';
import {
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

const NOT_FOUND = 'The item was not found.';
const FORBIDDEN = 'You do not have permission to do this.';

describe('US13 milestone shares (e2e)', () => {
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

  describe('role matrix', () => {
    const roles = (): Array<[string, string | undefined]> => [
      ['admin', world.admin.cookie],
      ['other PM', world.otherPm.cookie],
      ['worker', world.worker.cookie],
      ['viewer', world.viewer.cookie],
      ['no cookie', undefined],
    ];

    function expectDenied(
      role: string,
      status: number,
      body: { code: string; message: string },
      ownerStatus = 404,
    ): void {
      if (role === 'no cookie') {
        expect(status).toBe(401);
        expect(body.code).toBe('UNAUTHENTICATED');
      } else if (role === 'other PM') {
        // A PM can use the route; the item is outside their scope.
        expect(status).toBe(ownerStatus);
        expect(body).toMatchObject({ code: 'NOT_FOUND', message: NOT_FOUND });
      } else {
        expect(status).toBe(403);
        expect(body).toMatchObject({
          code: 'FORBIDDEN_ROLE',
          message: FORBIDDEN,
        });
      }
    }

    it('GET /projects/:id/milestone-shares: only the owning PM', async () => {
      await milestone('matrix list');
      for (const [role, cookie] of roles()) {
        const response = await client.get(
          `/projects/${projectId}/milestone-shares`,
          cookie,
        );
        expectDenied(role, response.status, response.body);
      }
      await client
        .get(`/projects/${projectId}/milestone-shares`, world.pm.cookie)
        .expect(200);
    });

    it('PUT and DELETE /milestones/:id/share: only the owning PM', async () => {
      const milestoneId = await milestone('matrix put');
      const unknownId = randomUUID();
      for (const [role, cookie] of roles()) {
        const put = await client.send(
          'put',
          `/milestones/${milestoneId}/share`,
          cookie,
          {},
        );
        expectDenied(role, put.status, put.body);
        const del = await client.send(
          'delete',
          `/milestones/${milestoneId}/share`,
          cookie,
        );
        expectDenied(role, del.status, del.body);
      }
      // 403 comes before 404: a Worker cannot learn that an id is unknown.
      const unknown = await client.send(
        'put',
        `/milestones/${unknownId}/share`,
        world.worker.cookie,
        {},
      );
      expect(unknown.status).toBe(403);
      const ownerUnknown = await client.send(
        'put',
        `/milestones/${unknownId}/share`,
        world.pm.cookie,
        {},
      );
      expect(ownerUnknown.status).toBe(404);
      await client
        .send('put', `/milestones/${milestoneId}/share`, world.pm.cookie, {})
        .expect(201);
    });

    it('queue, approve and reject: only an Admin', async () => {
      const milestoneId = await milestone('matrix decide');
      const shared = await client
        .send('put', `/milestones/${milestoneId}/share`, world.pm.cookie, {})
        .expect(201);
      const body = { expectedUpdatedAt: shared.body.data.updatedAt };

      const others: Array<[string, string | undefined]> = [
        ['PM', world.pm.cookie],
        ['other PM', world.otherPm.cookie],
        ['worker', world.worker.cookie],
        ['viewer', world.viewer.cookie],
        ['no cookie', undefined],
      ];
      for (const [role, cookie] of others) {
        const expected = role === 'no cookie' ? 401 : 403;
        expect((await client.get('/milestone-shares', cookie)).status).toBe(
          expected,
        );
        expect(
          (
            await client.send(
              'post',
              `/milestone-shares/${milestoneId}/approve`,
              cookie,
              body,
            )
          ).status,
        ).toBe(expected);
        expect(
          (
            await client.send(
              'post',
              `/milestone-shares/${randomUUID()}/reject`,
              cookie,
              { ...body, reason: 'No.' },
            )
          ).status,
        ).toBe(expected);
      }
      const queue = await client
        .get('/milestone-shares', world.admin.cookie)
        .expect(200);
      expect(
        queue.body.data.some(
          (item: { milestoneId: string }) => item.milestoneId === milestoneId,
        ),
      ).toBe(true);
    });

    it('progress updates and pins: only an Admin', async () => {
      const milestoneId = await milestone('matrix pins');
      await shareAndApprove(world, milestoneId);
      const updateId = (
        await world.prisma.progressUpdate.findFirstOrThrow({
          where: { milestoneId },
        })
      ).id;

      const others: Array<[string, string | undefined]> = [
        ['PM', world.pm.cookie],
        ['worker', world.worker.cookie],
        ['viewer', world.viewer.cookie],
        ['no cookie', undefined],
      ];
      for (const [role, cookie] of others) {
        const expected = role === 'no cookie' ? 401 : 403;
        expect((await client.get('/progress-updates', cookie)).status).toBe(
          expected,
        );
        expect(
          (
            await client.send(
              'post',
              `/progress-updates/${updateId}/pin`,
              cookie,
            )
          ).status,
        ).toBe(expected);
        expect(
          (
            await client.send(
              'delete',
              `/progress-updates/${updateId}/pin`,
              cookie,
            )
          ).status,
        ).toBe(expected);
      }
      await client.get('/progress-updates', world.admin.cookie).expect(200);
    });
  });

  describe('validation messages', () => {
    it('gives the exact message of the first failing rule', async () => {
      const milestoneId = await milestone('validation');
      const put = (body: object) =>
        client.send(
          'put',
          `/milestones/${milestoneId}/share`,
          world.pm.cookie,
          body,
        );

      const tooLong = await put({ nextAction: 'x'.repeat(201) }).expect(400);
      expect(tooLong.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        message: 'Enter a next action of 200 characters or fewer.',
      });
      const blank = await put({ nextAction: '   ' }).expect(400);
      expect(blank.body.message).toBe(
        'Enter a next action of 200 characters or fewer.',
      );
      const stranger = await put({ responsibleId: randomUUID() }).expect(400);
      expect(stranger.body).toMatchObject({
        code: 'RESPONSIBLE_NOT_MEMBER',
        message: 'The responsible person must be a member of this project.',
      });
      const notUuid = await put({ responsibleId: 'abc' }).expect(400);
      expect(notUuid.body.code).toBe('RESPONSIBLE_NOT_MEMBER');
      const unknownField = await put({ colour: 'red' }).expect(400);
      expect(unknownField.body.code).toBe('VALIDATION_FAILED');
    });

    it('validates the decision bodies and the queue filter', async () => {
      const milestoneId = await milestone('decision validation');
      const shared = await client
        .send('put', `/milestones/${milestoneId}/share`, world.pm.cookie, {})
        .expect(201);
      const stamp = shared.body.data.updatedAt as string;
      const reject = (body: object) =>
        client.send(
          'post',
          `/milestone-shares/${milestoneId}/reject`,
          world.admin.cookie,
          body,
        );

      expect((await reject({ expectedUpdatedAt: stamp })).body).toMatchObject({
        code: 'REASON_REQUIRED',
        message: 'Enter a reason.',
      });
      expect(
        (await reject({ expectedUpdatedAt: stamp, reason: '   ' })).body.code,
      ).toBe('REASON_REQUIRED');
      expect(
        (
          await reject({
            expectedUpdatedAt: stamp,
            reason: 'x'.repeat(501),
          })
        ).body,
      ).toMatchObject({
        code: 'VALIDATION_FAILED',
        message: 'The reason must be 500 characters or fewer.',
      });
      const badStamp = await client
        .send(
          'post',
          `/milestone-shares/${milestoneId}/approve`,
          world.admin.cookie,
          { expectedUpdatedAt: '2027-01-04' },
        )
        .expect(400);
      expect(badStamp.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        message: 'Send the updatedAt value you last saw.',
      });
      const badStatus = await client
        .get('/milestone-shares?status=DONE', world.admin.cookie)
        .expect(400);
      expect(badStatus.body).toMatchObject({
        code: 'INVALID_STATUS',
        message: 'Select a valid status.',
      });
      const badId = await client
        .get('/progress-updates?projectId=nope', world.admin.cookie)
        .expect(400);
      expect(badId.body.code).toBe('INVALID_ID');
      const badPath = await client
        .send('post', '/progress-updates/nope/pin', world.admin.cookie)
        .expect(400);
      expect(badPath.body.code).toBe('INVALID_ID');
    });
  });
});
