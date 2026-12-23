import {
  Controller,
  HttpStatus,
  Module,
  Param,
  Post,
  UseFilters,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  type INestApplication,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AttachmentAccessRegistry } from '../src/attachments/attachment-access.registry.js';
import { AttachmentUploadInterceptor } from '../src/attachments/attachment-upload.interceptor.js';
import {
  FILE_REQUIRED_MESSAGE,
  FILE_TOO_LARGE_MESSAGE,
  INVALID_FILE_TYPE_MESSAGES,
  UPLOAD_SHAPE_MESSAGE,
  type AttachmentRecord,
  type UploadedFile as UploadedFileType,
} from '../src/attachments/attachment.types.js';
import { AttachmentsModule } from '../src/attachments/attachments.module.js';
import { AttachmentsService } from '../src/attachments/attachments.service.js';
import type { AuthenticatedUser } from '../src/auth/auth.types.js';
import { ACCESS_TOKEN_COOKIE } from '../src/auth/auth.types.js';
import { AuthModule } from '../src/auth/auth.module.js';
import { CurrentUser } from '../src/auth/decorators/current-user.decorator.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard.js';
import { apiError } from '../src/common/api-error.js';
import { ApiSingleMessageFilter } from '../src/common/filters/api-single-message.filter.js';
import type { AttachmentKind } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
/** Marks the rows this spec creates, so afterAll can delete them. */
const CAPTION = 'e2e-uploads-spec';
const MAX_BYTES = 5_242_880;

if (!PASSWORD) {
  throw new Error('SEED_PASSWORD is not set for the e2e suite.');
}

/** Test-only upload route: the real routes arrive with US08 and US12. */
@Controller('test-uploads')
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
class TestUploadsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Post(':kind')
  @UseInterceptors(AttachmentUploadInterceptor)
  async upload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('kind') kind: string,
    @UploadedFile() file: UploadedFileType | undefined,
  ) {
    if (kind !== 'RECEIPT' && kind !== 'POLICY_IMAGE') {
      throw apiError(HttpStatus.BAD_REQUEST, 'INVALID_ID', 'Unknown kind.');
    }
    const data = await this.attachments.store({
      file,
      kind: kind as AttachmentKind,
      uploader: user,
      caption: CAPTION,
    });
    return { data };
  }
}

@Module({
  imports: [AuthModule, AttachmentsModule],
  controllers: [TestUploadsController],
})
class TestUploadsModule {}

/**
 * AppModule registers the real RECEIPT check (US08 expenses) when it starts.
 * This spec tests the shared store with its own checks, so it swaps the
 * registry for a double: the last `register` for a kind wins, and an
 * unregistered kind cannot be downloaded.
 */
class LastWinsAccessRegistry {
  private readonly checks = new Map<
    AttachmentKind,
    (user: AuthenticatedUser, attachment: AttachmentRecord) => Promise<boolean>
  >();

  register(
    kind: AttachmentKind,
    check: (
      user: AuthenticatedUser,
      attachment: AttachmentRecord,
    ) => Promise<boolean>,
  ): void {
    this.checks.set(kind, check);
  }

  async canAccess(
    user: AuthenticatedUser,
    attachment: AttachmentRecord,
  ): Promise<boolean> {
    const check = this.checks.get(attachment.kind);
    return check ? check(user, attachment) : false;
  }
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

function jpeg(size: number): Buffer {
  const buffer = Buffer.alloc(size, 0x41);
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]).copy(buffer);
  return buffer;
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

describe('Shared uploads (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let pmCookie: string;
  let adminCookie: string;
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

  function upload(
    kind: string,
    file?: { buffer: Buffer; name: string; type?: string },
    cookie = pmCookie,
  ) {
    const call = request(app.getHttpServer())
      .post(`/test-uploads/${kind}`)
      .set('Cookie', cookie)
      .set(CSRF);
    if (file) {
      call.attach('file', file.buffer, {
        filename: file.name,
        contentType: file.type ?? 'image/jpeg',
      });
    }
    return call;
  }

  function download(id: string, cookie?: string) {
    const call = request(app.getHttpServer()).get(`/attachments/${id}`);
    if (cookie) {
      call.set('Cookie', cookie);
    }
    return call;
  }

  async function uploadOk(kind: string, buffer: Buffer, name: string) {
    const response = await upload(kind, { buffer, name }).expect(201);
    return response.body.data as {
      id: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      readStatus: string;
    };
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

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule, TestUploadsModule],
    })
      .overrideProvider(AttachmentAccessRegistry)
      .useValue(new LastWinsAccessRegistry())
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app, moduleFixture.get(ConfigService));
    await app.init();
    prisma = moduleFixture.get(PrismaService);

    // RECEIPT: Project Manager and Admin may download, Worker may not. This
    // replaces the real expense check, which the double lets us do.
    // POLICY_IMAGE is left unregistered on purpose.
    moduleFixture
      .get(AttachmentAccessRegistry)
      .register(
        'RECEIPT',
        async (user) =>
          user.role === 'PROJECT_MANAGER' || user.role === 'ADMIN',
      );

    pmCookie = await login('pm@rafconsult.test');
    adminCookie = await login('admin@rafconsult.test');
    workerCookie = await login('worker@rafconsult.test');
    viewerCookie = await login('viewer@rafconsult.test');

    await prisma.attachment.deleteMany({ where: { caption: CAPTION } });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.attachment.deleteMany({ where: { caption: CAPTION } });
    }
    if (app) {
      await app.close();
    }
  });

  it('stores a JPEG upload and returns its metadata', async () => {
    const bytes = jpeg(2048);
    const response = await upload('RECEIPT', {
      buffer: bytes,
      name: 'lunch.jpg',
    }).expect(201);

    expect(response.body.data).toEqual({
      id: expect.any(String),
      fileName: 'lunch.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 2048,
      readStatus: 'PENDING',
    });

    const row = await prisma.attachment.findUniqueOrThrow({
      where: { id: response.body.data.id },
    });
    expect(row.kind).toBe('RECEIPT');
    expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(Buffer.from(row.data).equals(bytes)).toBe(true);
  });

  it('stores the detected type, not the browser type or the extension', async () => {
    const pdf = Buffer.from('%PDF-1.4\n% fake receipt\n');
    const meta = await uploadOk('RECEIPT', pdf, '../../scans/receipt.png');
    expect(meta.mimeType).toBe('application/pdf');
    expect(meta.fileName).toBe('receipt.png');
  });

  it('keeps a non-ASCII file name and encodes it in Content-Disposition', async () => {
    const bytes = jpeg(256);
    const meta = await uploadOk('RECEIPT', bytes, '收据.jpg');
    expect(meta.fileName).toBe('收据.jpg');

    const response = await download(meta.id, pmCookie)
      .buffer(true)
      .parse(binaryParser)
      .expect(200);
    expect(response.headers['content-disposition']).toBe(
      `inline; filename="__.jpg"; filename*=UTF-8''%E6%94%B6%E6%8D%AE.jpg`,
    );
  });

  it('stores PNG and WebP uploads with their detected types', async () => {
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(64, 1),
    ]);
    const webp = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from([0x40, 0x00, 0x00, 0x00]),
      Buffer.from('WEBPVP8 '),
      Buffer.alloc(64, 2),
    ]);

    const pngMeta = await uploadOk('RECEIPT', png, 'scan.jpg');
    expect(pngMeta.mimeType).toBe('image/png');
    const webpMeta = await uploadOk('POLICY_IMAGE', webp, 'scan.png');
    expect(webpMeta.mimeType).toBe('image/webp');

    const response = await download(pngMeta.id, pmCookie)
      .buffer(true)
      .parse(binaryParser)
      .expect(200);
    expect(response.headers['content-type']).toBe('image/png');
    expect(Buffer.from(response.body).equals(png)).toBe(true);
  });

  it('rejects two files with 400 VALIDATION_FAILED', async () => {
    const response = await request(app.getHttpServer())
      .post('/test-uploads/RECEIPT')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .attach('file', jpeg(128), { filename: 'a.jpg' })
      .attach('file', jpeg(128), { filename: 'b.jpg' });
    expectError(response, 400, 'VALIDATION_FAILED', UPLOAD_SHAPE_MESSAGE);
  });

  it('rejects a file in a field not named "file" with 400 VALIDATION_FAILED', async () => {
    const response = await request(app.getHttpServer())
      .post('/test-uploads/RECEIPT')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .attach('document', jpeg(128), { filename: 'a.jpg' });
    expectError(response, 400, 'VALIDATION_FAILED', UPLOAD_SHAPE_MESSAGE);
  });

  it('accepts a file of exactly 5 MB', async () => {
    const meta = await uploadOk('RECEIPT', jpeg(MAX_BYTES), 'exact.jpg');
    expect(meta.sizeBytes).toBe(MAX_BYTES);
  });

  it('rejects a file of 5 MB + 1 byte with 413 FILE_TOO_LARGE', async () => {
    const response = await upload('RECEIPT', {
      buffer: jpeg(MAX_BYTES + 1),
      name: 'big.jpg',
    });
    expectError(response, 413, 'FILE_TOO_LARGE', FILE_TOO_LARGE_MESSAGE);
  });

  it('rejects a request with no file with 400 FILE_REQUIRED', async () => {
    const noBody = await upload('RECEIPT');
    expectError(noBody, 400, 'FILE_REQUIRED', FILE_REQUIRED_MESSAGE);

    const fieldsOnly = await upload('RECEIPT').field('note', 'hello');
    expectError(fieldsOnly, 400, 'FILE_REQUIRED', FILE_REQUIRED_MESSAGE);
  });

  it('rejects an empty file with 400 FILE_REQUIRED', async () => {
    const response = await upload('RECEIPT', {
      buffer: Buffer.alloc(0),
      name: 'empty.jpg',
    });
    expectError(response, 400, 'FILE_REQUIRED', FILE_REQUIRED_MESSAGE);
  });

  it('rejects a text file named .jpg with the receipt message', async () => {
    const response = await upload('RECEIPT', {
      buffer: Buffer.from('this is not an image'),
      name: 'receipt.jpg',
      type: 'image/jpeg',
    });
    expectError(
      response,
      400,
      'INVALID_FILE_TYPE',
      INVALID_FILE_TYPE_MESSAGES.RECEIPT,
    );
  });

  it('rejects a PDF as a policy image with the image message', async () => {
    const response = await upload('POLICY_IMAGE', {
      buffer: Buffer.from('%PDF-1.4\n'),
      name: 'policy.pdf',
      type: 'application/pdf',
    });
    expectError(
      response,
      400,
      'INVALID_FILE_TYPE',
      INVALID_FILE_TYPE_MESSAGES.POLICY_IMAGE,
    );
  });

  it('lets an allowed user download identical bytes with the contract headers', async () => {
    const bytes = jpeg(4096);
    const meta = await uploadOk('RECEIPT', bytes, 'my receipt.jpg');

    for (const cookie of [pmCookie, adminCookie]) {
      const response = await download(meta.id, cookie)
        .buffer(true)
        .parse(binaryParser)
        .expect(200);

      expect(Buffer.from(response.body).equals(bytes)).toBe(true);
      expect(response.headers['content-type']).toBe('image/jpeg');
      expect(response.headers['content-disposition']).toBe(
        `inline; filename="my receipt.jpg"; filename*=UTF-8''my%20receipt.jpg`,
      );
      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['content-security-policy']).toBe(
        "sandbox; default-src 'none'",
      );
      expect(response.headers['content-length']).toBe(String(bytes.length));
    }
  });

  it('returns 404 NOT_FOUND to a user the access check denies', async () => {
    const meta = await uploadOk('RECEIPT', jpeg(512), 'denied.jpg');
    const response = await download(meta.id, workerCookie);
    expectError(response, 404, 'NOT_FOUND', 'The item was not found.');
  });

  it('returns 403 FORBIDDEN_ROLE to a Viewer, before any lookup', async () => {
    const meta = await uploadOk('RECEIPT', jpeg(512), 'viewer.jpg');
    expectError(
      await download(meta.id, viewerCookie),
      403,
      'FORBIDDEN_ROLE',
      'You do not have permission to do this.',
    );
    // A missing id gives the same 403, so a Viewer learns nothing.
    expectError(
      await download('3f2b8f0e-6f55-4c0e-9c1e-0d2f3a4b5c6d', viewerCookie),
      403,
      'FORBIDDEN_ROLE',
      'You do not have permission to do this.',
    );
  });

  it('returns 404 for a kind with no registered access check', async () => {
    const meta = await uploadOk('POLICY_IMAGE', jpeg(512), 'policy.jpg');
    for (const cookie of [pmCookie, adminCookie]) {
      expectError(
        await download(meta.id, cookie),
        404,
        'NOT_FOUND',
        'The item was not found.',
      );
    }
  });

  it('returns 404 for an attachment that does not exist', async () => {
    expectError(
      await download('3f2b8f0e-6f55-4c0e-9c1e-0d2f3a4b5c6d', pmCookie),
      404,
      'NOT_FOUND',
      'The item was not found.',
    );
  });

  it('returns 400 INVALID_ID for a bad UUID', async () => {
    expectError(
      await download('not-a-uuid', pmCookie),
      400,
      'INVALID_ID',
      'The identifier is not valid.',
    );
  });

  it('returns 401 without a cookie', async () => {
    const response = await download('3f2b8f0e-6f55-4c0e-9c1e-0d2f3a4b5c6d');
    expectError(response, 401, 'UNAUTHENTICATED', 'Authentication required');
  });
});
