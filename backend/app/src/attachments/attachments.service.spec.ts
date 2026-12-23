import { createHash } from 'node:crypto';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ATTACHMENT_STORED } from './attachment-events.js';
import {
  FILE_REQUIRED_MESSAGE,
  FILE_TOO_LARGE_MESSAGE,
  INVALID_FILE_TYPE_MESSAGES,
  type UploadedFile,
} from './attachment.types.js';
import { AttachmentsService } from './attachments.service.js';

const UPLOADER = { id: 'user-1', fullName: 'Pat Manager' };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PDF = Buffer.from('%PDF-1.4 test');

function upload(buffer: Buffer<ArrayBuffer>, name = 'x.jpg'): UploadedFile {
  return {
    originalname: name,
    mimetype: 'image/jpeg',
    size: buffer.length,
    buffer,
  };
}

interface CreateArgs {
  data: Record<string, unknown>;
  select: Record<string, true>;
}

/** Fake `attachment.create`: returns the selected columns of the new row. */
async function fakeCreate({
  data,
  select,
}: CreateArgs): Promise<Record<string, unknown>> {
  const row: Record<string, unknown> = {
    id: 'att-1',
    caption: null,
    readAt: null,
    createdAt: new Date(),
    ...data,
  };
  const picked: Record<string, unknown> = {};
  for (const key of Object.keys(select)) {
    picked[key] = row[key];
  }
  return picked;
}

/** The event is emitted on the next tick; wait for it. */
function nextTick(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function setup() {
  const create = vi.fn(fakeCreate);
  const findUnique = vi.fn();
  const deleteMany = vi.fn().mockResolvedValue({ count: 1 });
  const prisma = {
    attachment: { create, findUnique, deleteMany },
  } as unknown as PrismaService;
  const emit = vi.fn();
  const service = new AttachmentsService(prisma, {
    emit,
  } as unknown as EventEmitter2);
  return { service, create, findUnique, deleteMany, emit };
}

describe('AttachmentsService.store', () => {
  it.each([
    ['no file', undefined],
    ['an empty file', upload(Buffer.alloc(0))],
  ])('rejects %s with FILE_REQUIRED', async (_name, file) => {
    const { service, create } = setup();
    await expect(
      service.store({ file, kind: 'RECEIPT', uploader: UPLOADER }),
    ).rejects.toMatchObject({
      status: 400,
      response: { code: 'FILE_REQUIRED', message: FILE_REQUIRED_MESSAGE },
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects text for a receipt with the receipt message', async () => {
    const { service, create } = setup();
    await expect(
      service.store({
        file: upload(Buffer.from('hello'), 'fake.jpg'),
        kind: 'RECEIPT',
        uploader: UPLOADER,
      }),
    ).rejects.toMatchObject({
      status: 400,
      response: {
        code: 'INVALID_FILE_TYPE',
        message: INVALID_FILE_TYPE_MESSAGES.RECEIPT,
      },
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects a PDF for a policy image with the image message', async () => {
    const { service } = setup();
    await expect(
      service.store({
        file: upload(PDF, 'policy.png'),
        kind: 'POLICY_IMAGE',
        uploader: UPLOADER,
      }),
    ).rejects.toMatchObject({
      status: 400,
      response: {
        code: 'INVALID_FILE_TYPE',
        message: INVALID_FILE_TYPE_MESSAGES.POLICY_IMAGE,
      },
    });
  });

  it('accepts a PDF for a receipt', async () => {
    const { service } = setup();
    const meta = await service.store({
      file: upload(PDF, 'r.pdf'),
      kind: 'RECEIPT',
      uploader: UPLOADER,
    });
    expect(meta.mimeType).toBe('application/pdf');
  });

  it('rejects a file over 5 MB with FILE_TOO_LARGE', async () => {
    const { service, create } = setup();
    const big = Buffer.alloc(5_242_881);
    JPEG.copy(big);
    await expect(
      service.store({ file: upload(big), kind: 'RECEIPT', uploader: UPLOADER }),
    ).rejects.toMatchObject({
      status: 413,
      response: { code: 'FILE_TOO_LARGE', message: FILE_TOO_LARGE_MESSAGE },
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('stores the hash, the detected type and the clean name', async () => {
    const { service, create } = setup();
    const file = {
      ...upload(JPEG, '../dir/re\u0000ceipt.png'),
      mimetype: 'image/png',
    };

    const meta = await service.store({
      file,
      kind: 'RECEIPT',
      uploader: UPLOADER,
      caption: 'Lunch',
    });

    const data = create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      kind: 'RECEIPT',
      fileName: 'receipt.png',
      mimeType: 'image/jpeg',
      sizeBytes: JPEG.length,
      sha256: createHash('sha256').update(JPEG).digest('hex'),
      caption: 'Lunch',
      uploadedBy: 'user-1',
      uploadedByName: 'Pat Manager',
      readStatus: 'PENDING',
    });
    expect(data.data).toBe(JPEG);
    expect(meta).toEqual({
      id: 'att-1',
      fileName: 'receipt.png',
      mimeType: 'image/jpeg',
      sizeBytes: JPEG.length,
      readStatus: 'PENDING',
    });
  });

  it('never selects or returns the bytes', async () => {
    const { service, create } = setup();
    const meta = await service.store({
      file: upload(JPEG),
      kind: 'RECEIPT',
      uploader: UPLOADER,
    });
    expect(create.mock.calls[0][0].select).not.toHaveProperty('data');
    expect(create.mock.calls[0][0].select).not.toHaveProperty('extractedText');
    expect(meta).not.toHaveProperty('data');
    expect(Object.keys(meta).sort()).toEqual([
      'fileName',
      'id',
      'mimeType',
      'readStatus',
      'sizeBytes',
    ]);
  });

  it('emits ATTACHMENT_STORED on the next tick when no transaction is given', async () => {
    const { service, emit } = setup();
    await service.store({
      file: upload(JPEG),
      kind: 'POLICY_IMAGE',
      uploader: UPLOADER,
    });
    // Not inside the request: nothing has been emitted yet.
    expect(emit).not.toHaveBeenCalled();

    await nextTick();
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith(ATTACHMENT_STORED, {
      attachmentId: 'att-1',
      kind: 'POLICY_IMAGE',
      sha256: createHash('sha256').update(JPEG).digest('hex'),
    });
  });

  it('does not fail the upload when a listener throws', async () => {
    const { service, emit } = setup();
    emit.mockImplementation(() => {
      throw new Error('listener failed');
    });
    const meta = await service.store({
      file: upload(JPEG),
      kind: 'RECEIPT',
      uploader: UPLOADER,
    });
    await nextTick();
    expect(emit).toHaveBeenCalledTimes(1);
    expect(meta.id).toBe('att-1');
  });

  it('writes through the transaction and does not emit', async () => {
    const { service, create, emit } = setup();
    const txCreate = vi.fn(fakeCreate);
    const tx = {
      attachment: { create: txCreate },
    } as unknown as Prisma.TransactionClient;

    await service.store({
      file: upload(JPEG),
      kind: 'RECEIPT',
      uploader: UPLOADER,
      tx,
    });
    await nextTick();

    expect(txCreate).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });
});

describe('AttachmentsService other methods', () => {
  it('emitStored emits for a stored attachment', async () => {
    const { service, findUnique, emit } = setup();
    findUnique.mockResolvedValue({
      id: 'att-9',
      kind: 'RECEIPT',
      sha256: 'ab'.repeat(32),
    });
    await service.emitStored('att-9');
    await nextTick();
    expect(emit).toHaveBeenCalledWith(ATTACHMENT_STORED, {
      attachmentId: 'att-9',
      kind: 'RECEIPT',
      sha256: 'ab'.repeat(32),
    });
  });

  it('emitStored does nothing for a missing attachment', async () => {
    const { service, findUnique, emit } = setup();
    findUnique.mockResolvedValue(null);
    await service.emitStored('missing');
    await nextTick();
    expect(emit).not.toHaveBeenCalled();
  });

  it('findMeta never selects the bytes', async () => {
    const { service, findUnique } = setup();
    findUnique.mockResolvedValue(null);
    await service.findMeta('att-1');
    expect(findUnique.mock.calls[0][0].select).not.toHaveProperty('data');
  });

  it('getContent selects the bytes and returns a Buffer', async () => {
    const { service, findUnique } = setup();
    findUnique.mockResolvedValue({
      id: 'att-1',
      data: new Uint8Array([1, 2, 3]),
    });
    const content = await service.getContent('att-1');
    expect(findUnique.mock.calls[0][0].select.data).toBe(true);
    expect(Buffer.isBuffer(content?.data)).toBe(true);
    expect([...(content?.data ?? [])]).toEqual([1, 2, 3]);
  });

  it('getContent returns null for a missing attachment', async () => {
    const { service, findUnique } = setup();
    findUnique.mockResolvedValue(null);
    expect(await service.getContent('x')).toBeNull();
  });

  it('delete reports whether a row was removed, and honours tx', async () => {
    const { service, deleteMany } = setup();
    expect(await service.delete('att-1')).toBe(true);
    deleteMany.mockResolvedValueOnce({ count: 0 });
    expect(await service.delete('att-2')).toBe(false);

    const txDelete = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      attachment: { deleteMany: txDelete },
    } as unknown as Prisma.TransactionClient;
    await service.delete('att-3', tx);
    expect(txDelete).toHaveBeenCalledWith({ where: { id: 'att-3' } });
    expect(deleteMany).toHaveBeenCalledTimes(2);
  });
});
