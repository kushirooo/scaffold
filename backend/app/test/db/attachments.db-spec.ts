import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { createTestPrismaService } from './support/test-database.js';

const CAPTION = 'db-spec-attachments';
const USER_ID = '3f2b8f0e-6f55-4c0e-9c1e-0d2f3a4b5c6d';

describe('attachments size limit (real PostgreSQL)', () => {
  let prisma: PrismaService;

  function insert(sizeBytes: number) {
    return prisma.attachment.create({
      data: {
        kind: 'RECEIPT',
        fileName: 'size.jpg',
        mimeType: 'image/jpeg',
        sizeBytes,
        sha256: 'a'.repeat(64),
        data: Buffer.from([0xff, 0xd8, 0xff]),
        caption: CAPTION,
        uploadedBy: USER_ID,
        uploadedByName: 'Db Spec',
      },
    });
  }

  beforeAll(() => {
    prisma = createTestPrismaService();
  });

  beforeEach(async () => {
    await prisma.attachment.deleteMany({ where: { caption: CAPTION } });
  });

  afterAll(async () => {
    await prisma.attachment.deleteMany({ where: { caption: CAPTION } });
    await prisma.$disconnect();
  });

  it.each([1, 5_242_880])('accepts size_bytes = %i', async (size) => {
    const row = await insert(size);
    expect(row.sizeBytes).toBe(size);
    expect(row.readStatus).toBe('PENDING');
  });

  it.each([0, 5_242_881, -1])(
    'rejects size_bytes = %i with attachments_size_limit',
    async (size) => {
      await expect(insert(size)).rejects.toThrow(/attachments_size_limit/);
    },
  );
});
