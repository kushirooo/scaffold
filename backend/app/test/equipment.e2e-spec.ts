import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ACCESS_TOKEN_COOKIE } from '../src/auth/auth.types.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { addDays, todayInTimeZone } from '../src/common/date.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
const PREFIX = 'US07 test ';
const TIME_ZONE = process.env.APP_TIMEZONE ?? 'Asia/Kuala_Lumpur';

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

describe('US07 equipment inventory and assignment (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let pmCookie: string;
  let workerCookie: string;
  let viewerCookie: string;

  async function login(email: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .set(CSRF)
      .send({ email, password: PASSWORD })
      .expect(200);
    return accessCookie(response);
  }

  async function cleanFixtures(): Promise<void> {
    await prisma.equipmentAssignment.deleteMany({
      where: { equipment: { name: { startsWith: PREFIX } } },
    });
    await prisma.equipmentStatusHistory.deleteMany({
      where: { equipment: { name: { startsWith: PREFIX } } },
    });
    await prisma.equipment.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.equipmentType.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.project.deleteMany({ where: { name: { startsWith: PREFIX } } });
  }

  async function createProject(name: string): Promise<string> {
    const today = todayInTimeZone(TIME_ZONE);
    const response = await request(app.getHttpServer())
      .post('/projects')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        name: `${PREFIX}${name}`,
        description: 'Project for US07 equipment API coverage.',
        startDate: today,
        endDate: addDays(today, 30),
        budget: 10000,
      })
      .expect(201);
    return response.body.id as string;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    configureApp(app, moduleFixture.get(ConfigService));
    await app.init();
    prisma = moduleFixture.get(PrismaService);

    pmCookie = await login('pm@rafconsult.test');
    workerCookie = await login('worker@rafconsult.test');
    viewerCookie = await login('viewer@rafconsult.test');
    await cleanFixtures();
  });

  afterAll(async () => {
    if (prisma) await cleanFixtures();
    if (app) await app.close();
  });

  it('enforces Project Manager access and validates inventory input', async () => {
    await request(app.getHttpServer())
      .get('/equipment')
      .set('Cookie', workerCookie)
      .expect(403);
    await request(app.getHttpServer())
      .get('/equipment/types')
      .set('Cookie', viewerCookie)
      .expect(403);

    await request(app.getHttpServer())
      .post('/equipment')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ name: 'Invalid quantity', type: 'Unknown', location: 'Store', quantity: 0 })
      .expect(400);
  });

  it('creates a type and quantity-priced inventory, filters rows, and summarizes all stock', async () => {
    const typeResponse = await request(app.getHttpServer())
      .post('/equipment/types')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ name: `${PREFIX}Power Tool` })
      .expect(201);
    const equipmentTypeId = typeResponse.body.data.id as string;

    await request(app.getHttpServer())
      .post('/equipment/types')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ name: `${PREFIX}power tool` })
      .expect(409);

    const created = await request(app.getHttpServer())
      .post('/equipment')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        name: `${PREFIX}Impact Driver`,
        type: `${PREFIX}Power Tool`,
        location: 'Workshop A',
        quantity: 3,
        unitCost: 250.75,
      })
      .expect(201);
    expect(created.body.data).toMatchObject({
      typeId: equipmentTypeId,
      quantity: 3,
      unitCost: 250.75,
      status: 'AVAILABLE',
      currentAssignment: null,
      isOverdue: false,
    });

    const equipmentId = created.body.data.id as string;
    const update = await request(app.getHttpServer())
      .patch(`/equipment/${equipmentId}`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ location: 'Workshop B' })
      .expect(200);
    expect(update.body.data.location).toBe('Workshop B');

    const filtered = await request(app.getHttpServer())
      .get(`/equipment?status=AVAILABLE&type=${encodeURIComponent(`${PREFIX}Power Tool`)}`)
      .set('Cookie', pmCookie)
      .expect(200);
    expect(filtered.body.data.items).toHaveLength(1);
    expect(filtered.body.data.summary).toContainEqual({
      type: `${PREFIX}Power Tool`,
      total: 3,
      available: 3,
      inUse: 0,
      maintenance: 0,
      decommissioned: 0,
    });
  });

  it('assigns equipment, records checkout and return, calculates overdue and cost, and retains status history', async () => {
    const projectId = await createProject('equipment project');
    const equipment = await prisma.equipment.findFirstOrThrow({
      where: { name: `${PREFIX}Impact Driver` },
    });
    const today = todayInTimeZone(TIME_ZONE);
    const checkoutDate = addDays(today, -5);
    const expectedReturnDate = addDays(today, -1);

    const assigned = await request(app.getHttpServer())
      .post(`/equipment/${equipment.id}/assignments`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ projectId, checkoutDate, expectedReturnDate })
      .expect(201);
    expect(assigned.body.data).toMatchObject({
      status: 'IN_USE',
      isOverdue: true,
      currentAssignment: {
        projectId,
        checkedOutByName: 'Faizal Ibrahim',
        checkoutDate,
        expectedReturnDate,
        returnedAt: null,
      },
    });

    const cost = await request(app.getHttpServer())
      .get(`/equipment/projects/${projectId}/cost`)
      .set('Cookie', pmCookie)
      .expect(200);
    expect(cost.body.data).toEqual({
      projectId,
      assignedQuantity: 3,
      equipmentCost: 752.25,
    });

    await request(app.getHttpServer())
      .post(`/equipment/${equipment.id}/assignments`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ projectId })
      .expect(409);

    const maintenance = await request(app.getHttpServer())
      .patch(`/equipment/${equipment.id}/status`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ status: 'MAINTENANCE', notes: 'Replace worn battery.' })
      .expect(200);
    expect(maintenance.body.data).toMatchObject({
      status: 'MAINTENANCE',
      maintenanceNotes: 'Replace worn battery.',
      isOverdue: false,
      currentAssignment: null,
    });

    const assignmentHistory = await request(app.getHttpServer())
      .get(`/equipment/${equipment.id}/assignments`)
      .set('Cookie', pmCookie)
      .expect(200);
    expect(assignmentHistory.body).toHaveLength(1);
    expect(assignmentHistory.body[0]).toMatchObject({
      checkedOutByName: 'Faizal Ibrahim',
      returnedByName: 'Faizal Ibrahim',
      returnedAt: expect.any(String),
    });

    await request(app.getHttpServer())
      .patch(`/equipment/${equipment.id}/status`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ status: 'AVAILABLE' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/equipment/${equipment.id}/status`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ status: 'DECOMMISSIONED' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/equipment/${equipment.id}/assignments`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ projectId })
      .expect(409);
    await request(app.getHttpServer())
      .patch(`/equipment/${equipment.id}/status`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ status: 'AVAILABLE' })
      .expect(200);

    const statusHistory = await request(app.getHttpServer())
      .get(`/equipment/${equipment.id}/status-history`)
      .set('Cookie', pmCookie)
      .expect(200);
    expect(statusHistory.body.data).toHaveLength(6);
    expect(
      statusHistory.body.data
        .map((event: { toStatus: string }) => event.toStatus)
        .sort(),
    ).toEqual(
      ['AVAILABLE', 'AVAILABLE', 'AVAILABLE', 'DECOMMISSIONED', 'IN_USE', 'MAINTENANCE'].sort(),
    );
    expect(statusHistory.body.data).toContainEqual(
      expect.objectContaining({
        fromStatus: 'IN_USE',
        toStatus: 'MAINTENANCE',
        notes: 'Replace worn battery.',
        changedByName: 'Faizal Ibrahim',
      }),
    );
  });

  it('refuses to delete a used type but allows an unused type to be removed', async () => {
    const usedType = await prisma.equipmentType.findFirstOrThrow({
      where: { name: `${PREFIX}Power Tool` },
    });
    await request(app.getHttpServer())
      .delete(`/equipment/types/${usedType.id}`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .expect(409);

    const unused = await request(app.getHttpServer())
      .post('/equipment/types')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ name: `${PREFIX}Unused Type` })
      .expect(201);
    await request(app.getHttpServer())
      .delete(`/equipment/types/${unused.body.data.id as string}`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .expect(200);
  });
});
