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
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deleteTestExpenses } from './support/expense-cleanup.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
const PREFIX = 'US08 receipt test ';
const FILE_PREFIX = 'us08receipt-';
const OTHER_PM_PREFIX = 'us08r-pm-';
const TIME_ZONE = process.env.APP_TIMEZONE ?? 'Asia/Kuala_Lumpur';
const TODAY = todayInTimeZone(TIME_ZONE);
const MAX_BYTES = 5_242_880;

if (!PASSWORD) {
  throw new Error('SEED_PASSWORD is not set for the e2e suite.');
}

const NOT_FOUND = 'The item was not found.';
const FORBIDDEN = 'You do not have permission to do this.';
const LOCKED_MESSAGE = 'An approved expense cannot be changed.';
const RECEIPT_TYPE_MESSAGE = 'Upload a JPEG, PNG, WebP or PDF file.';

const TEST_EXPENSES: Prisma.ExpenseWhereInput = {
  OR: [
    { project: { name: { startsWith: PREFIX } } },
    { description: { startsWith: PREFIX } },
  ],
};

function jpeg(size: number, fill = 0x41): Buffer {
  const buffer = Buffer.alloc(size, fill);
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]).copy(buffer);
  return buffer;
}

function png(): Buffer {
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(64, 1),
  ]);
}

function webp(): Buffer {
  return Buffer.concat([
    Buffer.from('RIFF'),
    Buffer.from([0x40, 0x00, 0x00, 0x00]),
    Buffer.from('WEBPVP8 '),
    Buffer.alloc(64, 2),
  ]);
}

function pdf(): Buffer {
  return Buffer.from('%PDF-1.4\n% fake receipt\n');
}

function binaryParser(
  res: request.Response,
  callback: (error: Error | null, body: Buffer) => void,
): void {
  const chunks: Buffer[] = [];
  (res as unknown as NodeJS.ReadableStream).on('data', (chunk: Buffer) =>
    chunks.push(chunk),
  );
  (res as unknown as NodeJS.ReadableStream).on('end', () =>
    callback(null, Buffer.concat(chunks)),
  );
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

describe('US08 expense receipts (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let pmCookie: string;
  let pmId: string;
  let adminCookie: string;
  let adminId: string;
  let workerCookie: string;
  let viewerCookie: string;
  let otherPmCookie: string;
  let projectId: string;
  let fileCounter = 0;

  function fileName(ext: string): string {
    fileCounter += 1;
    return `${FILE_PREFIX}${fileCounter}.${ext}`;
  }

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

  async function createProject(name: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/projects')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        name: `${PREFIX}${name}`,
        description: 'US08 receipt API coverage.',
        startDate: TODAY,
        endDate: addDays(TODAY, 90),
        budget: 10000,
      })
      .expect(201);
    return response.body.id as string;
  }

  async function createExpense(inProject = projectId): Promise<string> {
    const response = await request(app.getHttpServer())
      .post(`/projects/${inProject}/expenses`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        description: `${PREFIX}Cement`,
        amount: 100,
        expenseDate: TODAY,
        category: 'MATERIALS',
      })
      .expect(201);
    return response.body.data.id as string;
  }

  async function createGeneral(): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/expenses/general')
      .set('Cookie', adminCookie)
      .set(CSRF)
      .send({
        description: `${PREFIX}General`,
        amount: 100,
        expenseDate: TODAY,
        category: 'OTHER',
      })
      .expect(201);
    return response.body.data.id as string;
  }

  function upload(
    expenseId: string,
    cookie: string,
    file?: { buffer: Buffer; name: string; type?: string },
  ) {
    const call = request(app.getHttpServer())
      .post(`/expenses/${expenseId}/receipt`)
      .set('Cookie', cookie)
      .set(CSRF);
    if (file) {
      call.attach('file', file.buffer, {
        filename: file.name,
        contentType: file.type ?? 'application/octet-stream',
      });
    }
    return call;
  }

  function removeReceipt(expenseId: string, cookie: string) {
    return request(app.getHttpServer())
      .delete(`/expenses/${expenseId}/receipt`)
      .set('Cookie', cookie)
      .set(CSRF);
  }

  function download(attachmentId: string, cookie: string) {
    return request(app.getHttpServer())
      .get(`/attachments/${attachmentId}`)
      .set('Cookie', cookie)
      .buffer(true)
      .parse(binaryParser);
  }

  async function uploadOk(
    expenseId: string,
    buffer: Buffer,
    ext = 'jpg',
    cookie = pmCookie,
  ): Promise<{ id: string; fileName: string }> {
    const name = fileName(ext);
    const response = await upload(expenseId, cookie, {
      buffer,
      name,
    }).expect(200);
    return response.body.data.receipt as { id: string; fileName: string };
  }

  async function setStatus(
    expenseId: string,
    status: 'APPROVED' | 'REJECTED',
  ): Promise<void> {
    await prisma.expense.update({
      where: { id: expenseId },
      data: {
        status,
        decidedBy: adminId,
        decidedByName: 'Admin',
        decidedAt: new Date(),
        rejectionReason: status === 'REJECTED' ? 'Unclear receipt.' : null,
      },
    });
  }

  async function attachmentExists(id: string): Promise<boolean> {
    return (await prisma.attachment.count({ where: { id } })) > 0;
  }

  async function cleanup(): Promise<void> {
    await deleteTestExpenses(prisma, TEST_EXPENSES);
    await prisma.attachment.deleteMany({
      where: { fileName: { startsWith: FILE_PREFIX } },
    });
    if (pmId) {
      await prisma.project.deleteMany({
        where: { ownerId: pmId, name: { startsWith: PREFIX } },
      });
    }
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app, moduleFixture.get(ConfigService));
    await app.init();
    prisma = moduleFixture.get(PrismaService);

    ({ cookie: pmCookie, id: pmId } = await login('pm@rafconsult.test'));
    ({ cookie: adminCookie, id: adminId } = await login(
      'admin@rafconsult.test',
    ));
    ({ cookie: workerCookie } = await login('worker@rafconsult.test'));
    ({ cookie: viewerCookie } = await login('viewer@rafconsult.test'));

    await prisma.user.deleteMany({
      where: { email: { startsWith: OTHER_PM_PREFIX } },
    });
    const pmCredential = await prisma.credential.findUniqueOrThrow({
      where: { userId: pmId },
    });
    const email = `${OTHER_PM_PREFIX}${Date.now()}@rafconsult.test`;
    await prisma.user.create({
      data: {
        email,
        fullName: 'US08 Receipt Other PM',
        role: 'PROJECT_MANAGER',
        isActive: true,
        credential: { create: { passwordHash: pmCredential.passwordHash } },
      },
    });
    ({ cookie: otherPmCookie } = await login(email));

    await cleanup();
    projectId = await createProject('main');
  });

  afterAll(async () => {
    if (prisma) {
      await cleanup();
      await prisma.user.deleteMany({
        where: { email: { startsWith: OTHER_PM_PREFIX } },
      });
    }
    if (app) {
      await app.close();
    }
  });

  describe('upload', () => {
    it.each([
      ['JPEG', 'jpg', () => jpeg(2048), 'image/jpeg'],
      ['PNG', 'png', () => png(), 'image/png'],
      ['WebP', 'webp', () => webp(), 'image/webp'],
      ['PDF', 'pdf', () => pdf(), 'application/pdf'],
    ])(
      'accepts a %s and stores the detected type',
      async (_label, ext, bytes, mime) => {
        const expenseId = await createExpense();
        const buffer = bytes();
        const name = fileName(ext);

        // The browser claims a wrong type: only the bytes count.
        const response = await upload(expenseId, pmCookie, {
          buffer,
          name,
          type: 'text/plain',
        }).expect(200);

        expect(response.body.message).toBe('Receipt uploaded.');
        expect(response.body.data.id).toBe(expenseId);
        expect(response.body.data.status).toBe('PENDING');
        expect(response.body.data.receipt).toEqual({
          id: expect.any(String),
          fileName: name,
          mimeType: mime,
          sizeBytes: buffer.length,
          readStatus: 'PENDING',
        });

        const row = await prisma.expense.findUniqueOrThrow({
          where: { id: expenseId },
        });
        expect(row.receiptId).toBe(response.body.data.receipt.id);
      },
    );

    it('rejects a file over 5 MB with 413 FILE_TOO_LARGE', async () => {
      const expenseId = await createExpense();
      const name = fileName('jpg');
      const response = await upload(expenseId, pmCookie, {
        buffer: jpeg(MAX_BYTES + 1),
        name,
      });
      expectError(
        response,
        413,
        'FILE_TOO_LARGE',
        'The file must be 5 MB or smaller.',
      );
      expect(await prisma.attachment.count({ where: { fileName: name } })).toBe(
        0,
      );
    });

    it('accepts a file of exactly 5 MB', async () => {
      const expenseId = await createExpense();
      const receipt = await uploadOk(expenseId, jpeg(MAX_BYTES));
      expect(receipt.id).toEqual(expect.any(String));
    });

    it('rejects a text file named x.jpg with INVALID_FILE_TYPE', async () => {
      const expenseId = await createExpense();
      const response = await upload(expenseId, pmCookie, {
        buffer: Buffer.from('this is not an image'),
        name: 'x.jpg',
        type: 'image/jpeg',
      });
      expectError(response, 400, 'INVALID_FILE_TYPE', RECEIPT_TYPE_MESSAGE);
      const row = await prisma.expense.findUniqueOrThrow({
        where: { id: expenseId },
      });
      expect(row.receiptId).toBeNull();
    });

    it('rejects a request with no file with FILE_REQUIRED', async () => {
      const expenseId = await createExpense();
      const response = await upload(expenseId, pmCookie);
      expectError(response, 400, 'FILE_REQUIRED', 'Choose a file to upload.');
    });

    it('rejects a second file and a wrongly named field', async () => {
      const expenseId = await createExpense();
      const two = await request(app.getHttpServer())
        .post(`/expenses/${expenseId}/receipt`)
        .set('Cookie', pmCookie)
        .set(CSRF)
        .attach('file', jpeg(128), { filename: 'a.jpg' })
        .attach('file', jpeg(128), { filename: 'b.jpg' });
      expect(two.status).toBe(400);
      expect(two.body.code).toBe('VALIDATION_FAILED');

      const wrong = await request(app.getHttpServer())
        .post(`/expenses/${expenseId}/receipt`)
        .set('Cookie', pmCookie)
        .set(CSRF)
        .attach('document', jpeg(128), { filename: 'a.jpg' });
      expect(wrong.status).toBe(400);
      expect(wrong.body.code).toBe('VALIDATION_FAILED');
    });

    it('replaces the receipt and deletes the old file', async () => {
      const expenseId = await createExpense();
      const first = await uploadOk(expenseId, jpeg(512, 0x11));
      expect(await attachmentExists(first.id)).toBe(true);

      const second = await uploadOk(expenseId, png(), 'png');

      expect(second.id).not.toBe(first.id);
      expect(await attachmentExists(first.id)).toBe(false);
      expect(await attachmentExists(second.id)).toBe(true);
      const row = await prisma.expense.findUniqueOrThrow({
        where: { id: expenseId },
      });
      expect(row.receiptId).toBe(second.id);
    });

    it('keeps the old receipt when the replacement is invalid', async () => {
      const expenseId = await createExpense();
      const first = await uploadOk(expenseId, jpeg(512));

      await upload(expenseId, pmCookie, {
        buffer: Buffer.from('nope'),
        name: 'bad.jpg',
      }).expect(400);

      const row = await prisma.expense.findUniqueOrThrow({
        where: { id: expenseId },
      });
      expect(row.receiptId).toBe(first.id);
      expect(await attachmentExists(first.id)).toBe(true);
    });

    it('lists the receipt meta in the expense list, without bytes', async () => {
      const expenseId = await createExpense();
      const receipt = await uploadOk(expenseId, jpeg(300));
      const list = await request(app.getHttpServer())
        .get(`/projects/${projectId}/expenses`)
        .set('Cookie', pmCookie)
        .expect(200);
      const item = list.body.data.find(
        (entry: { id: string }) => entry.id === expenseId,
      );
      expect(item.receipt).toEqual({
        id: receipt.id,
        fileName: receipt.fileName,
        mimeType: 'image/jpeg',
        sizeBytes: 300,
        // The US12 reader runs after the response: with AI off it settles on
        // SKIPPED (contract 9.3), so the list may already show it.
        readStatus: expect.stringMatching(/^(PENDING|SKIPPED)$/),
      });
      expect(JSON.stringify(item)).not.toContain('"data":{');
    });

    it('works on a general expense for an Admin', async () => {
      const expenseId = await createGeneral();
      await uploadOk(expenseId, jpeg(256), 'jpg', adminCookie);
    });
  });

  describe('remove', () => {
    it('removes the receipt and its file, then gives 404', async () => {
      const expenseId = await createExpense();
      const receipt = await uploadOk(expenseId, jpeg(512));

      const response = await removeReceipt(expenseId, pmCookie).expect(200);
      expect(response.body.message).toBe('Receipt removed.');
      expect(response.body.data.id).toBe(expenseId);
      expect(response.body.data.receipt).toBeNull();
      expect(await attachmentExists(receipt.id)).toBe(false);

      expectError(
        await removeReceipt(expenseId, pmCookie),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
    });

    it('gives 404 for an expense that never had a receipt', async () => {
      const expenseId = await createExpense();
      expectError(
        await removeReceipt(expenseId, pmCookie),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
    });
  });

  describe('approved expense', () => {
    it('gives 409 EXPENSE_LOCKED and leaves no new file behind', async () => {
      const expenseId = await createExpense();
      const receipt = await uploadOk(expenseId, jpeg(512));
      await setStatus(expenseId, 'APPROVED');

      const name = fileName('jpg');
      expectError(
        await upload(expenseId, pmCookie, { buffer: jpeg(256), name }),
        409,
        'EXPENSE_LOCKED',
        LOCKED_MESSAGE,
      );
      expect(await prisma.attachment.count({ where: { fileName: name } })).toBe(
        0,
      );

      expectError(
        await removeReceipt(expenseId, pmCookie),
        409,
        'EXPENSE_LOCKED',
        LOCKED_MESSAGE,
      );

      const row = await prisma.expense.findUniqueOrThrow({
        where: { id: expenseId },
      });
      expect(row.receiptId).toBe(receipt.id);
      expect(await attachmentExists(receipt.id)).toBe(true);
    });
  });

  describe('rejected expense', () => {
    it('goes back to PENDING on upload', async () => {
      const expenseId = await createExpense();
      await setStatus(expenseId, 'REJECTED');

      const response = await upload(expenseId, pmCookie, {
        buffer: jpeg(256),
        name: fileName('jpg'),
      }).expect(200);

      expect(response.body.message).toBe(
        'Receipt uploaded and expense sent for approval again.',
      );
      expect(response.body.data).toMatchObject({
        status: 'PENDING',
        isLocked: false,
        decidedBy: null,
        decidedByName: null,
        decidedAt: null,
        rejectionReason: null,
      });
    });

    it('goes back to PENDING on remove', async () => {
      const expenseId = await createExpense();
      await uploadOk(expenseId, jpeg(256));
      await setStatus(expenseId, 'REJECTED');

      const response = await removeReceipt(expenseId, pmCookie).expect(200);

      expect(response.body.message).toBe(
        'Receipt removed and expense sent for approval again.',
      );
      expect(response.body.data).toMatchObject({
        status: 'PENDING',
        receipt: null,
        decidedBy: null,
        decidedByName: null,
        decidedAt: null,
        rejectionReason: null,
      });
    });
  });

  describe('access to the receipt routes', () => {
    let expenseId: string;
    let generalId: string;

    beforeAll(async () => {
      expenseId = await createExpense();
      generalId = await createGeneral();
    });

    it.each([
      ['Worker', () => workerCookie],
      ['Viewer', () => viewerCookie],
    ])('%s gets 403 on upload and remove', async (_role, cookie) => {
      const name = fileName('jpg');
      expectError(
        await upload(expenseId, cookie(), { buffer: jpeg(128), name }),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
      expectError(
        await removeReceipt(expenseId, cookie()),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
      expect(await prisma.attachment.count({ where: { fileName: name } })).toBe(
        0,
      );
    });

    it('another PM gets 404', async () => {
      expectError(
        await upload(expenseId, otherPmCookie, {
          buffer: jpeg(128),
          name: fileName('jpg'),
        }),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
      expectError(
        await removeReceipt(expenseId, otherPmCookie),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
    });

    it('an Admin on a project expense gets 403', async () => {
      expectError(
        await upload(expenseId, adminCookie, {
          buffer: jpeg(128),
          name: fileName('jpg'),
        }),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
      expectError(
        await removeReceipt(expenseId, adminCookie),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
    });

    it('a PM on a general expense gets 404', async () => {
      expectError(
        await upload(generalId, pmCookie, {
          buffer: jpeg(128),
          name: fileName('jpg'),
        }),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
    });

    it('an Admin on a general expense gets 200', async () => {
      await upload(generalId, adminCookie, {
        buffer: jpeg(128),
        name: fileName('jpg'),
      }).expect(200);
      await removeReceipt(generalId, adminCookie).expect(200);
    });

    it('a deleted expense gives 404', async () => {
      const deleted = await createExpense();
      await request(app.getHttpServer())
        .delete(`/expenses/${deleted}`)
        .set('Cookie', pmCookie)
        .set(CSRF)
        .expect(200);
      expectError(
        await upload(deleted, pmCookie, {
          buffer: jpeg(128),
          name: fileName('jpg'),
        }),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
    });
  });

  describe('download', () => {
    it('gives the owning PM identical bytes and the contract headers', async () => {
      const expenseId = await createExpense();
      const bytes = jpeg(4096, 0x5a);
      const receipt = await uploadOk(expenseId, bytes);

      const response = await download(receipt.id, pmCookie).expect(200);

      expect(Buffer.from(response.body).equals(bytes)).toBe(true);
      expect(response.headers['content-type']).toBe('image/jpeg');
      expect(response.headers['content-disposition']).toBe(
        `inline; filename="${receipt.fileName}"; filename*=UTF-8''${receipt.fileName}`,
      );
      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['content-security-policy']).toBe(
        "sandbox; default-src 'none'",
      );
    });

    it('lets an Admin download a project receipt and a general receipt', async () => {
      const projectExpense = await createExpense();
      const projectReceipt = await uploadOk(projectExpense, pdf(), 'pdf');
      const generalExpense = await createGeneral();
      const generalReceipt = await uploadOk(
        generalExpense,
        png(),
        'png',
        adminCookie,
      );

      const first = await download(projectReceipt.id, adminCookie).expect(200);
      expect(Buffer.from(first.body).equals(pdf())).toBe(true);
      expect(first.headers['content-type']).toBe('application/pdf');
      const second = await download(generalReceipt.id, adminCookie).expect(200);
      expect(Buffer.from(second.body).equals(png())).toBe(true);
    });

    it('gives another PM and a Worker 404, and a Viewer 403', async () => {
      const expenseId = await createExpense();
      const receipt = await uploadOk(expenseId, jpeg(256));

      expect((await download(receipt.id, otherPmCookie)).status).toBe(404);
      expect((await download(receipt.id, workerCookie)).status).toBe(404);
      expect((await download(receipt.id, viewerCookie)).status).toBe(403);
    });

    it('gives a PM 404 for a general-expense receipt', async () => {
      const expenseId = await createGeneral();
      const receipt = await uploadOk(expenseId, jpeg(256), 'jpg', adminCookie);
      expect((await download(receipt.id, pmCookie)).status).toBe(404);
    });

    it('gives 404 for the receipt of a soft-deleted expense', async () => {
      const expenseId = await createExpense();
      const receipt = await uploadOk(expenseId, jpeg(256));
      await download(receipt.id, pmCookie).expect(200);

      await request(app.getHttpServer())
        .delete(`/expenses/${expenseId}`)
        .set('Cookie', pmCookie)
        .set(CSRF)
        .expect(200);

      // The file row stays, but nobody can download it.
      expect(await attachmentExists(receipt.id)).toBe(true);
      expect((await download(receipt.id, pmCookie)).status).toBe(404);
      expect((await download(receipt.id, adminCookie)).status).toBe(404);
    });

    it('gives 404 for the receipt of an expense in an archived project', async () => {
      const archivedProject = await createProject('archived');
      const expenseId = await createExpense(archivedProject);
      const receipt = await uploadOk(expenseId, jpeg(256));
      await download(receipt.id, pmCookie).expect(200);

      await request(app.getHttpServer())
        .delete(`/projects/${archivedProject}`)
        .set('Cookie', pmCookie)
        .set(CSRF)
        .expect(200);

      expect((await download(receipt.id, pmCookie)).status).toBe(404);
      expect((await download(receipt.id, adminCookie)).status).toBe(404);
    });

    it('gives 404 once the receipt has been removed or replaced', async () => {
      const expenseId = await createExpense();
      const first = await uploadOk(expenseId, jpeg(256));
      await uploadOk(expenseId, png(), 'png');
      expect((await download(first.id, pmCookie)).status).toBe(404);
    });
  });
});
