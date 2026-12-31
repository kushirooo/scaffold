import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { addDays, todayInTimeZone } from '../src/common/date.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const csrf = { [CSRF_HEADER]: '1' };
const listing = {
  title: 'School extension',
  summary: 'New classrooms for a growing school.',
  description: 'A public description of the school extension.',
  category: 'EDUCATION',
  location: 'Seremban',
};
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);
const cardKeys = [
  'id',
  'title',
  'summary',
  'category',
  'location',
  'status',
  'startDate',
  'endDate',
  'isFeatured',
  'coverImage',
].sort();

describe('US14 public gallery', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let config: ConfigService;
  let pm: ReturnType<typeof request.agent>;
  let admin: ReturnType<typeof request.agent>;
  let worker: ReturnType<typeof request.agent>;
  let ownerId: string;
  const projectIds: string[] = [];

  async function login(agent: ReturnType<typeof request.agent>, role: string) {
    return agent
      .post('/auth/login')
      .set(csrf)
      .send({
        email: `${role}@rafconsult.test`,
        password: process.env.SEED_PASSWORD,
      })
      .expect(200);
  }

  async function project(
    status: 'ACTIVE' | 'COMPLETED' | 'ON_HOLD' = 'ACTIVE',
    endDate = new Date('2030-01-01'),
  ) {
    const row = await prisma.project.create({
      data: {
        ownerId,
        status,
        endDate,
        name: 'US14 test project',
        description: 'Internal project data',
        budget: 75000,
        startDate: new Date('2023-01-01'),
      },
    });
    projectIds.push(row.id);
    return `/projects/${row.id}/gallery-listing`;
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    prisma = app.get(PrismaService);
    config = app.get(ConfigService);
    configureApp(app, config);
    await app.init();
    pm = request.agent(app.getHttpServer());
    admin = request.agent(app.getHttpServer());
    worker = request.agent(app.getHttpServer());
    ownerId = (await login(pm, 'pm')).body.user.id as string;
    await login(admin, 'admin');
    await login(worker, 'worker');
  });

  afterEach(async () => {
    await prisma?.project.deleteMany({
      where: { id: { in: projectIds.splice(0) } },
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('publishes only approved, allowlisted data and photos, and hides them again after edits and removal', async () => {
    const path = await project('ON_HOLD');
    const publicApi = request(app.getHttpServer());
    await publicApi.get(path).expect(401);
    await worker.get(path).expect(403);
    await admin.get(path).expect(403);
    const empty = await pm
      .get(path)
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(empty.body).toEqual({ data: null });

    const created = (await pm.post(path).set(csrf).send(listing).expect(201))
      .body.data;
    const publicPath = `/public/projects/${created.id}`;
    const mod = `/gallery-listings/${created.id}`;
    await publicApi.get(publicPath).expect(404);
    await pm.post(path).set(csrf).send(listing).expect(409);
    await pm.patch(path).set(csrf).send({}).expect(400);
    await pm.patch(path).set(csrf).send({ title: null }).expect(400);
    await pm
      .patch(path)
      .set(csrf)
      .send({ coverImageId: 'wrong' })
      .expect(400)
      .expect((response) =>
        expect(response.body.code).toBe('INVALID_COVER_IMAGE'),
      );

    const upload = (
      await pm
        .post(`${path}/images`)
        .set(csrf)
        .field('caption', 'School entrance')
        .attach('file', jpeg, 'school.jpg')
        .expect(201)
    ).body.data;
    const photoId = upload.images[0].id as string;
    const photoPath = `/public/files/${photoId}`;
    await publicApi.get(photoPath).expect(404);
    await admin.get(`/attachments/${photoId}`).expect(200);
    await worker.get(`/attachments/${photoId}`).expect(404);

    const queue = (await admin.get('/gallery-listings').expect(200)).body.data;
    expect(
      queue.find((item: { id: string }) => item.id === created.id).ownerName,
    ).toBeTruthy();
    await admin
      .post(`${mod}/reject`)
      .set(csrf)
      .send({ expectedUpdatedAt: upload.updatedAt })
      .expect(400)
      .expect((response) => expect(response.body.code).toBe('REASON_REQUIRED'));
    await admin
      .post(`${mod}/approve`)
      .set(csrf)
      .send({ expectedUpdatedAt: created.updatedAt })
      .expect(409)
      .expect((response) => expect(response.body.code).toBe('LISTING_CHANGED'));
    const approve = () =>
      admin
        .post(`${mod}/approve`)
        .set(csrf)
        .send({ expectedUpdatedAt: upload.updatedAt });
    const reviews = await Promise.all([approve(), approve()]);
    expect(reviews.map((response) => response.status).sort()).toEqual([
      200, 409,
    ]);

    const card = (
      await publicApi.get('/public/projects?filter=active').expect(200)
    ).body.data.find((item: { id: string }) => item.id === created.id);
    expect(Object.keys(card).sort()).toEqual(cardKeys);
    expect(card).toMatchObject({
      status: 'ACTIVE',
      coverImage: { id: photoId, caption: 'School entrance' },
    });
    const detail = await publicApi
      .get(publicPath)
      .expect(200)
      .expect('Cache-Control', 'public, max-age=60');
    expect(Object.keys(detail.body.data).sort()).toEqual(
      [...cardKeys, 'description', 'images', 'publishedAt'].sort(),
    );
    expect((await worker.get(publicPath).expect(200)).body).toEqual(
      detail.body,
    );

    const file = await publicApi
      .get(photoPath)
      .expect(200)
      .expect('Content-Type', 'image/jpeg')
      .expect('Cache-Control', 'public, max-age=86400')
      .expect('X-Content-Type-Options', 'nosniff');
    const etag = file.headers.etag as string;
    expect(etag).toMatch(/^"[a-f0-9]{64}"$/);
    await publicApi.get(photoPath).set('If-None-Match', etag).expect(304);
    for (const kind of ['RECEIPT', 'POLICY_IMAGE'] as const) {
      const internal = await prisma.attachment.create({
        data: {
          kind,
          galleryListingId: created.id,
          fileName: 'internal.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: jpeg.length,
          sha256: '0'.repeat(64),
          data: jpeg,
          uploadedBy: ownerId,
          uploadedByName: 'Test project manager',
        },
        select: { id: true },
      });
      await publicApi.get(`/public/files/${internal.id}`).expect(404);
    }

    const projectPath = `/projects/${created.projectId}`;
    await admin
      .post(`${mod}/feature`)
      .set(csrf)
      .send({ featured: true })
      .expect(200);
    await pm.delete(projectPath).set(csrf).expect(200);
    await publicApi.get(publicPath).expect(404);
    await publicApi.get(photoPath).expect(404);
    await pm.post(`${projectPath}/restore`).set(csrf).expect(201);
    const restored = await publicApi.get(publicPath).expect(200);
    expect(restored.body.data.isFeatured).toBe(false);

    const edited = (
      await pm
        .patch(path)
        .set(csrf)
        .send({ title: 'Updated school extension' })
        .expect(200)
    ).body.data;
    expect(edited.status).toBe('PENDING');
    await publicApi.get(publicPath).expect(404);
    await publicApi.get(photoPath).set('If-None-Match', etag).expect(404);
    await admin
      .post(`${mod}/approve`)
      .set(csrf)
      .send({ expectedUpdatedAt: edited.updatedAt })
      .expect(200);
    await pm.post(`${mod}/remove`).set(csrf).send({}).expect(200);
    await publicApi.get(publicPath).expect(404);
    await publicApi.get(photoPath).expect(404);

    const resubmitted = (
      await pm
        .patch(path)
        .set(csrf)
        .send({ summary: 'Revised summary' })
        .expect(200)
    ).body.data;
    const rejected = await admin
      .post(`${mod}/reject`)
      .set(csrf)
      .send({
        expectedUpdatedAt: resubmitted.updatedAt,
        reason: 'Please update the photos.',
      })
      .expect(200);
    expect(rejected.body.data).toMatchObject({
      status: 'REJECTED',
      rejectionReason: 'Please update the photos.',
    });
    await publicApi.get(publicPath).expect(404);
  });

  it('filters completed projects at the 730-day boundary and caps featured listings', async () => {
    const publicApi = request(app.getHttpServer());
    const today = todayInTimeZone(config.getOrThrow('APP_TIMEZONE'));
    const ids = [];
    for (let index = 0; index < 7; index++) {
      const endDate = new Date(
        `${addDays(today, index === 0 ? -731 : -730)}T00:00:00Z`,
      );
      const path = await project('COMPLETED', endDate);
      const pending = (await pm.post(path).set(csrf).send(listing).expect(201))
        .body.data;
      const id = pending.id as string;
      ids.push(id);
      await admin
        .post(`/gallery-listings/${id}/approve`)
        .set(csrf)
        .send({ expectedUpdatedAt: pending.updatedAt })
        .expect(200);
    }
    const completed = await publicApi
      .get('/public/projects?filter=completed')
      .expect(200);
    expect(completed.body.data.map((item: { id: string }) => item.id)).toEqual(
      expect.arrayContaining(ids.slice(1)),
    );
    expect(
      completed.body.data.map((item: { id: string }) => item.id),
    ).not.toContain(ids[0]);

    const feature = (id: string) =>
      admin
        .post(`/gallery-listings/${id}/feature`)
        .set(csrf)
        .send({ featured: true });
    for (const id of ids.slice(0, 5)) await feature(id).expect(200);
    const final = await Promise.all(ids.slice(5).map(feature));
    expect(final.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(final.find((response) => response.status === 409)?.body.code).toBe(
      'TOO_MANY_FEATURED',
    );
    const featured = await publicApi
      .get('/public/projects?filter=featured')
      .expect(200);
    expect(featured.body.data).toHaveLength(6);
  });
});
