import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ACCESS_TOKEN_COOKIE } from '../src/auth/auth.types.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { addDays, todayInTimeZone } from '../src/common/date.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
const PREFIX = 'US07 test ';
const PM2_EMAIL = 'us07-pm2@rafconsult.test';
const TIME_ZONE = process.env.APP_TIMEZONE ?? 'Asia/Kuala_Lumpur';
const TYPE_NAME = `${PREFIX}Power Tool`;
const FORBIDDEN_MESSAGE = 'You do not have permission to do this.';
const UNAVAILABLE_MESSAGE = 'This equipment is not available.';
const INVALID_PROJECT_MESSAGE = 'Select a project that you manage.';
const ELSEWHERE_MESSAGE =
  'Only the manager of the project using this equipment can change it.';
const STATUS_NOT_ALLOWED_MESSAGE =
  'Set the status to Available, Maintenance or Decommissioned. To put equipment in use, assign it to a project.';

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

function expectError(
  response: request.Response,
  status: number,
  code: string,
  message: string,
): void {
  expect(response.status).toBe(status);
  expect(response.body.code).toBe(code);
  expect(response.body.message).toBe(message);
}

describe('US07 equipment inventory and assignment (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let pmCookie: string;
  let pmId: string;
  let pm2Cookie: string;
  let workerCookie: string;
  let viewerCookie: string;
  let adminCookie: string;
  let counter = 0;

  // Per-test fixtures, recreated in beforeEach.
  let projectId: string;
  let archivedProjectId: string;
  let pm2ProjectId: string;
  let projectName: string;

  async function login(email: string): Promise<{ cookie: string; id: string }> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .set(CSRF)
      .send({ email, password: PASSWORD })
      .expect(200);
    return {
      cookie: accessCookie(response),
      id: response.body.user.id as string,
    };
  }

  async function cleanFixtures(): Promise<void> {
    const where = {
      equipment: { type: { name: { startsWith: PREFIX } } },
    };
    await prisma.equipmentAssignment.deleteMany({ where });
    await prisma.equipmentStatusHistory.deleteMany({ where });
    await prisma.equipment.deleteMany({
      where: { type: { name: { startsWith: PREFIX } } },
    });
    await prisma.equipmentType.deleteMany({
      where: { name: { startsWith: PREFIX } },
    });
    await prisma.project.deleteMany({
      where: { name: { startsWith: PREFIX } },
    });
    await prisma.user.deleteMany({ where: { email: PM2_EMAIL } });
  }

  async function createProject(
    cookie: string,
    name: string,
  ): Promise<{ id: string; name: string }> {
    const today = todayInTimeZone(TIME_ZONE);
    const fullName = `${PREFIX}${name} ${(counter += 1)}`;
    const response = await request(app.getHttpServer())
      .post('/projects')
      .set('Cookie', cookie)
      .set(CSRF)
      .send({
        name: fullName,
        description: 'Project for US07 equipment API coverage.',
        startDate: today,
        endDate: addDays(today, 30),
        budget: 10000,
      })
      .expect(201);
    return { id: response.body.id as string, name: fullName };
  }

  async function createEquipment(
    options: { name?: string; quantity?: number; unitCost?: number } = {},
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/equipment')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        name: options.name ?? `${PREFIX}Item ${(counter += 1)}`,
        type: TYPE_NAME,
        location: 'Workshop A',
        quantity: options.quantity ?? 1,
        unitCost: options.unitCost ?? 10,
      })
      .expect(201);
    return response.body.data.id as string;
  }

  function assign(
    equipmentId: string,
    body: Record<string, unknown>,
    cookie = pmCookie,
  ) {
    return request(app.getHttpServer())
      .post(`/equipment/${equipmentId}/assignments`)
      .set('Cookie', cookie)
      .set(CSRF)
      .send(body);
  }

  function setStatus(
    equipmentId: string,
    body: Record<string, unknown>,
    cookie = pmCookie,
  ) {
    return request(app.getHttpServer())
      .patch(`/equipment/${equipmentId}/status`)
      .set('Cookie', cookie)
      .set(CSRF)
      .send(body);
  }

  function patchEquipment(
    equipmentId: string,
    body: Record<string, unknown>,
    cookie = pmCookie,
  ) {
    return request(app.getHttpServer())
      .patch(`/equipment/${equipmentId}`)
      .set('Cookie', cookie)
      .set(CSRF)
      .send(body);
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    configureApp(app, moduleFixture.get(ConfigService));
    await app.init();
    prisma = moduleFixture.get(PrismaService);

    await cleanFixtures();

    const passwordHash = await new PasswordHasher().hash(PASSWORD!);
    await prisma.user.create({
      data: {
        email: PM2_EMAIL,
        fullName: 'US07 Second PM',
        role: 'PROJECT_MANAGER',
        isActive: true,
        credential: {
          create: { passwordHash, passwordUpdatedAt: new Date() },
        },
      },
    });

    ({ cookie: pmCookie, id: pmId } = await login('pm@rafconsult.test'));
    ({ cookie: pm2Cookie } = await login(PM2_EMAIL));
    ({ cookie: workerCookie } = await login('worker@rafconsult.test'));
    ({ cookie: viewerCookie } = await login('viewer@rafconsult.test'));
    ({ cookie: adminCookie } = await login('admin@rafconsult.test'));

    await prisma.equipmentType.create({ data: { name: TYPE_NAME } });
  }, 30_000);

  beforeEach(async () => {
    const project = await createProject(pmCookie, 'project');
    projectId = project.id;
    projectName = project.name;
    const archived = await createProject(pmCookie, 'archived');
    archivedProjectId = archived.id;
    await prisma.project.update({
      where: { id: archivedProjectId },
      data: { isArchived: true },
    });
    pm2ProjectId = (await createProject(pm2Cookie, 'pm2 project')).id;
  });

  afterAll(async () => {
    if (prisma) await cleanFixtures();
    if (app) await app.close();
  }, 30_000);

  it('returns 403 FORBIDDEN_ROLE for worker, viewer and admin on every equipment route', async () => {
    const id = await createEquipment();
    for (const cookie of [workerCookie, viewerCookie, adminCookie]) {
      const server = () => request(app.getHttpServer());
      const calls = [
        () => server().get('/equipment').set('Cookie', cookie),
        () =>
          server()
            .post('/equipment')
            .set('Cookie', cookie)
            .set(CSRF)
            .send({ name: 'x', type: TYPE_NAME, location: 'y' }),
        () =>
          server()
            .patch(`/equipment/${id}/status`)
            .set('Cookie', cookie)
            .set(CSRF)
            .send({ status: 'MAINTENANCE' }),
        () => server().get('/equipment/types').set('Cookie', cookie),
        () =>
          server()
            .post('/equipment/types')
            .set('Cookie', cookie)
            .set(CSRF)
            .send({ name: `${PREFIX}Forbidden` }),
        () =>
          server()
            .get(`/equipment/projects/${projectId}/cost`)
            .set('Cookie', cookie),
        () =>
          server().get(`/equipment/${id}/assignments`).set('Cookie', cookie),
      ];
      for (const call of calls) {
        expectError(await call(), 403, 'FORBIDDEN_ROLE', FORBIDDEN_MESSAGE);
      }
    }
  });

  it('validates inventory input with contract codes and messages', async () => {
    const id = await createEquipment();
    const bad = await request(app.getHttpServer())
      .post('/equipment')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        name: 'Invalid quantity',
        type: TYPE_NAME,
        location: 'S',
        quantity: 0,
      });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('VALIDATION_FAILED');

    for (const field of ['name', 'location']) {
      const tooLong = await request(app.getHttpServer())
        .post('/equipment')
        .set('Cookie', pmCookie)
        .set(CSRF)
        .send({
          name: 'ok',
          type: TYPE_NAME,
          location: 'ok',
          [field]: 'x'.repeat(151),
        });
      expect(tooLong.status).toBe(400);
      expect(tooLong.body.code).toBe('VALIDATION_FAILED');
      const update = await patchEquipment(id, { [field]: 'x'.repeat(151) });
      expect(update.status).toBe(400);
      expect(update.body.code).toBe('VALIDATION_FAILED');
    }
    await patchEquipment(id, { name: 'x'.repeat(150) }).expect(200);

    expectError(
      await patchEquipment(id, {}),
      400,
      'VALIDATION_FAILED',
      'Provide at least one field to update.',
    );
    expectError(
      await request(app.getHttpServer())
        .get('/equipment?status=BROKEN')
        .set('Cookie', pmCookie),
      400,
      'INVALID_STATUS',
      'Select a valid status.',
    );
    expectError(
      await setStatus(id, { status: 'BROKEN' }),
      400,
      'INVALID_STATUS',
      'Select a valid status.',
    );
    expectError(
      await setStatus(id, { status: 'IN_USE' }),
      400,
      'STATUS_NOT_ALLOWED',
      STATUS_NOT_ALLOWED_MESSAGE,
    );
  });

  it('creates, updates, filters, sorts and summarizes inventory', async () => {
    const created = await request(app.getHttpServer())
      .post('/equipment')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        name: `${PREFIX}Impact Driver`,
        type: TYPE_NAME,
        location: 'Workshop A',
        quantity: 3,
        unitCost: 250.75,
      })
      .expect(201);
    expect(created.body.message).toBe('Equipment added successfully.');
    expect(created.body.data).toMatchObject({
      quantity: 3,
      unitCost: 250.75,
      status: 'AVAILABLE',
      currentAssignment: null,
      isOverdue: false,
    });
    const impactId = created.body.data.id as string;
    const secondId = await createEquipment({ name: `${PREFIX}Angle Grinder` });
    const decommissioned = await createEquipment({
      name: `${PREFIX}Retired Saw`,
      quantity: 2,
    });
    await setStatus(decommissioned, { status: 'DECOMMISSIONED' }).expect(200);

    const update = await patchEquipment(impactId, {
      location: 'Workshop B',
    }).expect(200);
    expect(update.body.data.location).toBe('Workshop B');

    const all = await request(app.getHttpServer())
      .get(`/equipment?type=${encodeURIComponent(TYPE_NAME)}`)
      .set('Cookie', pmCookie)
      .expect(200);
    const names = all.body.data.items.map(
      (item: { name: string }) => item.name,
    );
    expect(names).toEqual([...names].sort());
    expect(all.body.data.items.map((item: { id: string }) => item.id)).toEqual(
      expect.arrayContaining([impactId, secondId, decommissioned]),
    );
    expect(all.body.data.summary).toContainEqual({
      type: TYPE_NAME,
      items: all.body.data.items.length,
      total: expect.any(Number),
      available: expect.any(Number),
      inUse: 0,
      maintenance: 0,
      decommissioned: 2,
    });

    const filtered = await request(app.getHttpServer())
      .get(
        `/equipment?status=DECOMMISSIONED&type=${encodeURIComponent(TYPE_NAME)}`,
      )
      .set('Cookie', pmCookie)
      .expect(200);
    expect(filtered.body.data.items).toHaveLength(1);
  });

  it('rejects invalid assignments with contract codes and messages', async () => {
    const id = await createEquipment();
    const today = todayInTimeZone(TIME_ZONE);

    expectError(
      await assign(id, { projectId, checkoutDate: addDays(today, 1) }),
      400,
      'INVALID_CHECKOUT_DATE',
      'Checkout date cannot be in the future.',
    );
    expectError(
      await assign(id, {
        projectId,
        checkoutDate: today,
        expectedReturnDate: addDays(today, -1),
      }),
      400,
      'INVALID_RETURN_DATE',
      'Expected return date cannot be before the checkout date.',
    );
    for (const bad of [
      archivedProjectId,
      pm2ProjectId,
      '11111111-1111-4111-8111-111111111111',
    ]) {
      expectError(
        await assign(id, { projectId: bad }),
        400,
        'INVALID_PROJECT',
        INVALID_PROJECT_MESSAGE,
      );
    }

    await setStatus(id, { status: 'MAINTENANCE' }).expect(200);
    expectError(
      await assign(id, { projectId }),
      409,
      'EQUIPMENT_NOT_AVAILABLE',
      UNAVAILABLE_MESSAGE,
    );
    const item = await prisma.equipment.findUniqueOrThrow({ where: { id } });
    expect(item.status).toBe('MAINTENANCE');
  });

  it('lets exactly one of two simultaneous assignments win', async () => {
    const id = await createEquipment();
    const results = await Promise.all([
      assign(id, { projectId }),
      assign(id, { projectId }),
    ]);
    const statuses = results.map((result) => result.status).sort();
    expect(statuses).toEqual([201, 409]);
    const loser = results.find((result) => result.status === 409)!;
    expectError(loser, 409, 'EQUIPMENT_NOT_AVAILABLE', UNAVAILABLE_MESSAGE);
    expect(
      await prisma.equipmentAssignment.count({
        where: { equipmentId: id, returnedAt: null },
      }),
    ).toBe(1);
  });

  it('assigns, calculates overdue and cost, closes the assignment and keeps history', async () => {
    const id = await createEquipment({ quantity: 3, unitCost: 250.75 });
    const today = todayInTimeZone(TIME_ZONE);
    const checkoutDate = addDays(today, -5);
    const expectedReturnDate = addDays(today, -1);

    const assigned = await assign(id, {
      projectId,
      checkoutDate,
      expectedReturnDate,
    }).expect(201);
    expect(assigned.body.message).toBe('Equipment assigned successfully.');
    expect(assigned.body.data).toMatchObject({
      status: 'IN_USE',
      isOverdue: true,
      currentAssignment: {
        projectId,
        projectName,
        projectOwnerId: pmId,
        checkedOutByName: 'Faizal Ibrahim',
        checkoutDate,
        expectedReturnDate,
        returnedAt: null,
        returnedByName: null,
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

    const maintenance = await setStatus(id, {
      status: 'MAINTENANCE',
      notes: 'Replace worn battery.',
    }).expect(200);
    expect(maintenance.body.message).toBe('Equipment status updated.');
    expect(maintenance.body.data).toMatchObject({
      status: 'MAINTENANCE',
      maintenanceNotes: 'Replace worn battery.',
      isOverdue: false,
      currentAssignment: null,
    });

    const history = await request(app.getHttpServer())
      .get(`/equipment/${id}/assignments`)
      .set('Cookie', pmCookie)
      .expect(200);
    expect(Array.isArray(history.body.data)).toBe(true);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0]).toMatchObject({
      checkedOutByName: 'Faizal Ibrahim',
      returnedBy: pmId,
      returnedByName: 'Faizal Ibrahim',
      returnedAt: expect.any(String),
    });

    await setStatus(id, { status: 'AVAILABLE' }).expect(200);
    await setStatus(id, { status: 'DECOMMISSIONED' }).expect(200);
    expectError(
      await assign(id, { projectId }),
      409,
      'EQUIPMENT_NOT_AVAILABLE',
      UNAVAILABLE_MESSAGE,
    );
    await setStatus(id, { status: 'AVAILABLE' }).expect(200);

    const statusHistory = await request(app.getHttpServer())
      .get(`/equipment/${id}/status-history`)
      .set('Cookie', pmCookie)
      .expect(200);
    expect(statusHistory.body.data).toHaveLength(6);
    expect(statusHistory.body.data).toContainEqual(
      expect.objectContaining({
        fromStatus: 'AVAILABLE',
        toStatus: 'IN_USE',
        notes: `Assigned to project ${projectName}.`,
      }),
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

  it('answers a same-status change with 200, a message and no new history', async () => {
    const id = await createEquipment();
    const before = await prisma.equipmentStatusHistory.count({
      where: { equipmentId: id },
    });
    const response = await setStatus(id, { status: 'AVAILABLE' }).expect(200);
    expect(response.body.message).toBe('Equipment already has this status.');
    expect(response.body.data).toMatchObject({ id, status: 'AVAILABLE' });
    expect(
      await prisma.equipmentStatusHistory.count({ where: { equipmentId: id } }),
    ).toBe(before);
  });

  it('keeps a checked-out item editable only by the manager of its project', async () => {
    const id = await createEquipment();
    await assign(id, { projectId }).expect(201);

    expectError(
      await patchEquipment(id, { location: 'Elsewhere' }, pm2Cookie),
      403,
      'EQUIPMENT_ASSIGNED_ELSEWHERE',
      ELSEWHERE_MESSAGE,
    );
    expectError(
      await setStatus(id, { status: 'MAINTENANCE' }, pm2Cookie),
      403,
      'EQUIPMENT_ASSIGNED_ELSEWHERE',
      ELSEWHERE_MESSAGE,
    );
    const stillInUse = await prisma.equipment.findUniqueOrThrow({
      where: { id },
    });
    expect(stillInUse.status).toBe('IN_USE');

    // The other PM may still read both histories.
    await request(app.getHttpServer())
      .get(`/equipment/${id}/assignments`)
      .set('Cookie', pm2Cookie)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/equipment/${id}/status-history`)
      .set('Cookie', pm2Cookie)
      .expect(200);

    // The owner can change it, after which anyone may edit it.
    await setStatus(id, { status: 'AVAILABLE' }).expect(200);
    await patchEquipment(id, { location: 'Shared bay' }, pm2Cookie).expect(200);
    await setStatus(id, { status: 'MAINTENANCE' }, pm2Cookie).expect(200);

    const other = await createEquipment();
    const edited = await patchEquipment(
      other,
      { location: 'Second PM bay' },
      pm2Cookie,
    ).expect(200);
    expect(edited.body.data.location).toBe('Second PM bay');
  });

  it('maps a lost race on the open-assignment index to EQUIPMENT_NOT_AVAILABLE', async () => {
    const id = await createEquipment();
    await assign(id, { projectId }).expect(201);
    // Simulate a stale AVAILABLE read: force the status back while the open
    // assignment remains, so only the partial unique index can stop it.
    await prisma.equipment.update({
      where: { id },
      data: { status: 'AVAILABLE' },
    });
    expectError(
      await assign(id, { projectId }),
      409,
      'EQUIPMENT_NOT_AVAILABLE',
      UNAVAILABLE_MESSAGE,
    );
    expect(
      await prisma.equipmentAssignment.count({
        where: { equipmentId: id, returnedAt: null },
      }),
    ).toBe(1);
  });

  it('rejects conflicting updates, unknown types and bad transitions with codes and messages', async () => {
    const id = await createEquipment({ quantity: 2, unitCost: 5 });
    expectError(
      await patchEquipment(id, { type: `${PREFIX}No Such Type` }),
      400,
      'EQUIPMENT_TYPE_NOT_FOUND',
      'Choose an equipment type from the available type list.',
    );
    expectError(
      await request(app.getHttpServer())
        .post('/equipment')
        .set('Cookie', pmCookie)
        .set(CSRF)
        .send({
          name: `${PREFIX}x`,
          type: `${PREFIX}No Such Type`,
          location: 'S',
        }),
      400,
      'EQUIPMENT_TYPE_NOT_FOUND',
      'Choose an equipment type from the available type list.',
    );

    await assign(id, { projectId }).expect(201);
    for (const body of [{ quantity: 3 }, { unitCost: 6 }]) {
      expectError(
        await patchEquipment(id, body),
        409,
        'EQUIPMENT_ASSIGNED',
        'Quantity and unit cost cannot be changed while equipment is assigned.',
      );
    }

    await setStatus(id, { status: 'DECOMMISSIONED' }).expect(200);
    expectError(
      await setStatus(id, { status: 'MAINTENANCE' }),
      409,
      'INVALID_EQUIPMENT_STATUS_TRANSITION',
      'Equipment cannot move from DECOMMISSIONED to MAINTENANCE.',
    );

    expectError(
      await request(app.getHttpServer())
        .get(`/equipment/projects/${pm2ProjectId}/cost`)
        .set('Cookie', pmCookie),
      404,
      'NOT_FOUND',
      'The item was not found.',
    );
  });

  it('creates types case-insensitively and protects used types', async () => {
    const created = await request(app.getHttpServer())
      .post('/equipment/types')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ name: `${PREFIX}Fresh Type` })
      .expect(201);
    expect(created.body.message).toBe('Equipment type created successfully.');
    expectError(
      await request(app.getHttpServer())
        .post('/equipment/types')
        .set('Cookie', pmCookie)
        .set(CSRF)
        .send({ name: `${PREFIX}fresh type` }),
      409,
      'EQUIPMENT_TYPE_EXISTS',
      'An equipment type with this name already exists.',
    );
    await request(app.getHttpServer())
      .delete(`/equipment/types/${created.body.data.id as string}`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .expect(200);

    const used = await prisma.equipmentType.findFirstOrThrow({
      where: { name: TYPE_NAME },
    });
    await createEquipment();
    expectError(
      await request(app.getHttpServer())
        .delete(`/equipment/types/${used.id}`)
        .set('Cookie', pmCookie)
        .set(CSRF),
      409,
      'EQUIPMENT_TYPE_IN_USE',
      'An equipment type can only be deleted when no equipment uses it.',
    );
  });
});
