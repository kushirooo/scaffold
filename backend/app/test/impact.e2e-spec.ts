import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const csrf = { [CSRF_HEADER]: '1' };
const impact = {
  occurredOn: '2025-01-15',
  title: 'School handover',
  beneficiaries: 50,
  fundsRaised: 0,
};
const pdf = Buffer.from('%PDF-1.4\n');

describe('US15 community impact', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let pm: ReturnType<typeof request.agent>;
  let admin: ReturnType<typeof request.agent>;
  let worker: ReturnType<typeof request.agent>;
  let ownerId: string;
  const projectIds: string[] = [];

  async function signIn(role: string) {
    const agent = request.agent(app.getHttpServer());
    const response = await agent
      .post('/auth/login')
      .set(csrf)
      .send({
        email: `${role}@rafconsult.test`,
        password: process.env.SEED_PASSWORD,
      })
      .expect(200);
    return { agent, id: response.body.user.id as string };
  }

  async function project() {
    const row = await prisma.project.create({
      data: {
        ownerId,
        name: 'US15 test project',
        description: 'Internal project',
        status: 'ACTIVE',
        startDate: new Date('2025-01-01'),
        endDate: new Date('2035-01-01'),
        budget: 1000,
      },
    });
    projectIds.push(row.id);
    return row.id;
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    prisma = app.get(PrismaService);
    configureApp(app, app.get(ConfigService));
    await app.init();
    ({ agent: pm, id: ownerId } = await signIn('pm'));
    ({ agent: admin } = await signIn('admin'));
    ({ agent: worker } = await signIn('worker'));
  });

  afterEach(async () => {
    // The audit trail deliberately prevents hard-deleting US15 fixtures.
    await prisma.project.updateMany({
      where: { id: { in: projectIds.splice(0) } },
      data: { isArchived: true },
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('publishes only verified entries and their reports on an approved listing', async () => {
    const id = await project();
    const entries = `/projects/${id}/impact-entries`;
    const publicApi = request(app.getHttpServer());
    const listing = (
      await pm
        .post(`/projects/${id}/gallery-listing`)
        .set(csrf)
        .send({
          title: 'School',
          summary: 'Opened classrooms',
          description: 'New classrooms',
          category: 'EDUCATION',
        })
        .expect(201)
    ).body.data;
    const publicPath = `/public/projects/${listing.id}/impact`;

    await publicApi.get(publicPath).expect(404);
    await admin
      .post(`/gallery-listings/${listing.id}/approve`)
      .set(csrf)
      .send({ expectedUpdatedAt: listing.updatedAt })
      .expect(200);
    await worker.get(entries).expect(403);
    await admin.post(entries).set(csrf).send(impact).expect(403);
    const created = (await pm.post(entries).set(csrf).send(impact).expect(201))
      .body.data;
    const entryPath = `/impact-entries/${created.id}`;
    expect(created.status).toBe('PENDING');
    const upload = (
      await pm
        .post(`${entryPath}/files`)
        .set(csrf)
        .attach('file', pdf, 'handover.pdf')
        .expect(201)
    ).body.data;
    const [file] = upload.files;
    const report = `/public/files/${file.id}`;
    await publicApi.get(report).expect(404);
    await publicApi
      .get(publicPath)
      .expect(200)
      .expect(({ body }) => {
        expect(body.data).toEqual({
          totals: {
            beneficiaries: null,
            hoursWorked: null,
            fundsRaised: null,
            entryCount: 0,
          },
          entries: [],
          lastChangedAt: null,
        });
      });
    await admin
      .get('/impact-entries?status=PENDING')
      .expect(200)
      .expect(({ body }) => {
        expect(body.data).toContainEqual(
          expect.objectContaining({
            id: created.id,
            projectName: 'US15 test project',
          }),
        );
      });
    await pm
      .post(`${entryPath}/verify`)
      .set(csrf)
      .send({ expectedUpdatedAt: upload.updatedAt })
      .expect(403);
    await admin
      .post(`${entryPath}/verify`)
      .set(csrf)
      .send({ expectedUpdatedAt: created.updatedAt })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('IMPACT_CHANGED'));
    const verified = (
      await admin
        .post(`${entryPath}/verify`)
        .set(csrf)
        .send({ expectedUpdatedAt: upload.updatedAt })
        .expect(200)
    ).body.data;

    await publicApi
      .get(publicPath)
      .expect(200)
      .expect('Cache-Control', 'public, max-age=60')
      .expect(({ body }) => {
        expect(body.data).toEqual({
          totals: {
            beneficiaries: 50,
            hoursWorked: null,
            fundsRaised: 0,
            entryCount: 1,
          },
          entries: [
            {
              ...impact,
              id: created.id,
              description: null,
              hoursWorked: null,
              verifiedAt: verified.verifiedAt,
              files: [file],
            },
          ],
          lastChangedAt: verified.updatedAt,
        });
      });
    await publicApi
      .get(report)
      .expect(200)
      .expect('Content-Type', 'application/pdf')
      .expect('Content-Disposition', /^attachment;/);
    await publicApi
      .get(`${publicPath}/history`)
      .expect(200)
      .expect(({ body }) => {
        expect(body.data.map((row: { action: string }) => row.action)).toEqual([
          'VERIFIED',
          'FILE_ADDED',
          'CREATED',
        ]);
        expect(Object.keys(body.data[0]).sort()).toEqual([
          'action',
          'actorRole',
          'at',
          'changes',
          'entryTitle',
        ]);
      });
    await pm
      .delete(entryPath)
      .set(csrf)
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('IMPACT_VERIFIED'));
    await admin
      .patch(entryPath)
      .set(csrf)
      .send({ hoursWorked: 30 })
      .expect(200)
      .expect(({ body }) => expect(body.data.status).toBe('VERIFIED'));
    const edited = (
      await pm
        .patch(entryPath)
        .set(csrf)
        .send({ beneficiaries: null })
        .expect(200)
    ).body.data;
    expect(edited).toMatchObject({
      status: 'PENDING',
      verifiedAt: null,
      beneficiaries: null,
    });
    await publicApi.get(report).expect(404);
    await publicApi.get(`${publicPath}/history`).expect(200, { data: [] });

    const verifyAgain = () =>
      admin
        .post(`${entryPath}/verify`)
        .set(csrf)
        .send({ expectedUpdatedAt: edited.updatedAt });
    const decisions = await Promise.all([verifyAgain(), verifyAgain()]);
    expect(decisions.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(decisions.find(({ status }) => status === 409)?.body.code).toBe(
      'IMPACT_NOT_PENDING',
    );
    const reverified = decisions.find(({ status }) => status === 200)?.body
      .data;
    await admin
      .post(`${entryPath}/unverify`)
      .set(csrf)
      .send({ reason: '  Verify the source again.  ' })
      .expect(200)
      .expect(({ body }) => expect(body.data.verifiedAt).toBeNull());
    await admin
      .post(`${entryPath}/verify`)
      .set(csrf)
      .send({ expectedUpdatedAt: reverified.updatedAt })
      .expect(409);
    await pm.delete(entryPath).set(csrf).expect(200);
    expect(await prisma.attachment.count({ where: { id: file.id } })).toBe(1);
    const history = (await pm.get(`${entryPath}/history`).expect(200)).body
      .data;
    expect(history.at(-1)).toMatchObject({ action: 'DELETED', changes: [] });
    expect(history.at(-2)).toMatchObject({
      action: 'UNVERIFIED',
      changes: [
        { field: 'reason', from: null, to: 'Verify the source again.' },
      ],
    });
    expect(history).toContainEqual(
      expect.objectContaining({
        action: 'UPDATED',
        changes: [
          { field: 'beneficiaries', from: 50, to: null },
          { field: 'status', from: 'VERIFIED', to: 'PENDING' },
        ],
      }),
    );
    await expect(
      prisma.impactChangeLog.deleteMany({ where: { entryId: created.id } }),
    ).rejects.toThrow('IMPACT_LOG_APPEND_ONLY');
    await expect(
      prisma.impactChangeLog.updateMany({
        where: { entryId: created.id },
        data: { actorName: 'Modified' },
      }),
    ).rejects.toThrow('IMPACT_LOG_APPEND_ONLY');
    await pm
      .post(`/gallery-listings/${listing.id}/remove`)
      .set(csrf)
      .send({})
      .expect(200);
    await publicApi.get(publicPath).expect(404);
  });

  it('rejects invalid entry values and enforces the report limit', async () => {
    const path = `/projects/${await project()}/impact-entries`;
    for (const [fields, code] of [
      [{ occurredOn: '2025-02-30' }, 'INVALID_IMPACT_DATE'],
      [{ occurredOn: '1999-12-31' }, 'INVALID_IMPACT_DATE'],
      [{ occurredOn: '2999-01-01' }, 'INVALID_IMPACT_DATE'],
      [{ hoursWorked: 10_000_001 }, 'INVALID_IMPACT_NUMBER'],
      [{ beneficiaries: 0.5 }, 'INVALID_IMPACT_NUMBER'],
      [{ fundsRaised: 1e-7 }, 'INVALID_AMOUNT'],
    ] as const) {
      await pm
        .post(path)
        .set(csrf)
        .send({ ...impact, ...fields })
        .expect(400)
        .expect(({ body }) => expect(body.code).toBe(code));
    }
    const entry = (
      await pm
        .post(path)
        .set(csrf)
        .send({ ...impact, fundsRaised: 999_999_999_999.99 })
        .expect(201)
    ).body.data;
    expect(entry.fundsRaised).toBe(999_999_999_999.99);
    await expect(
      prisma.impactEntry.update({
        where: { id: entry.id },
        data: { beneficiaries: -1 },
      }),
    ).rejects.toThrow('impact_entries_numbers_non_negative');
    const entryPath = `/impact-entries/${entry.id}`;
    await pm.patch(entryPath).set(csrf).send({ title: null }).expect(400);
    await pm.patch(entryPath).set(csrf).send({}).expect(400);
    const pathFiles = `${entryPath}/files`;
    await pm
      .post(pathFiles)
      .set(csrf)
      .attach('file', Buffer.from('text'), 'invalid.pdf')
      .expect(400);
    let lastFile = '';
    for (let i = 0; i < 5; i++) {
      const response = await pm
        .post(pathFiles)
        .set(csrf)
        .attach('file', pdf, `report-${i}.pdf`)
        .expect(201);
      lastFile = response.body.data.files.find(
        (file: { fileName: string }) => file.fileName === `report-${i}.pdf`,
      ).id;
    }
    await pm
      .post(pathFiles)
      .set(csrf)
      .attach('file', pdf, 'extra.pdf')
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('TOO_MANY_FILES'));
    await pm
      .delete(`${pathFiles}/${lastFile}`)
      .set(csrf)
      .expect(200)
      .expect(({ body }) => expect(body.data.files).toHaveLength(4));
    expect(await prisma.attachment.count({ where: { id: lastFile } })).toBe(0);
  });
});
