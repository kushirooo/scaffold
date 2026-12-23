import type { AttachmentAccessRegistry } from '../attachments/attachment-access.registry.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ExpenseReceiptAccess } from './expense-receipt-access.js';

type Found = {
  projectId: string | null;
  project: { ownerId: string; isArchived: boolean } | null;
} | null;

function build(found: Found) {
  const findFirst = vi.fn().mockResolvedValue(found);
  const register = vi.fn();
  const access = new ExpenseReceiptAccess(
    { expense: { findFirst } } as unknown as PrismaService,
    { register } as unknown as AttachmentAccessRegistry,
  );
  return { access, findFirst, register };
}

function user(role: AuthenticatedUser['role'], id = 'u1'): AuthenticatedUser {
  return { id, email: 'x@test', fullName: 'X', role };
}

const OWNED = {
  projectId: 'p1',
  project: { ownerId: 'owner', isArchived: false },
};

describe('ExpenseReceiptAccess', () => {
  const attachment = { id: 'a1' };

  it('registers the RECEIPT check once on module init', async () => {
    const { access, register } = build(OWNED);
    access.onModuleInit();
    expect(register).toHaveBeenCalledTimes(1);
    expect(register.mock.calls[0][0]).toBe('RECEIPT');
    const check = register.mock.calls[0][1] as (
      u: AuthenticatedUser,
      a: { id: string },
    ) => Promise<boolean>;
    expect(await check(user('ADMIN'), attachment)).toBe(true);
  });

  it('looks only for a live expense that links the file', async () => {
    const { access, findFirst } = build(OWNED);
    await access.canDownload(user('ADMIN'), attachment);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { receiptId: 'a1', deletedAt: null },
      }),
    );
  });

  it.each(['ADMIN', 'PROJECT_MANAGER', 'WORKER', 'VIEWER'] as const)(
    'denies %s when no live expense links the file (deleted or orphan)',
    async (role) => {
      const { access } = build(null);
      expect(await access.canDownload(user(role, 'owner'), attachment)).toBe(
        false,
      );
    },
  );

  describe('general expense', () => {
    const general = { projectId: null, project: null };

    it('allows an Admin only', async () => {
      const { access } = build(general);
      expect(await access.canDownload(user('ADMIN'), attachment)).toBe(true);
      for (const role of ['PROJECT_MANAGER', 'WORKER', 'VIEWER'] as const) {
        expect(await access.canDownload(user(role, 'owner'), attachment)).toBe(
          false,
        );
      }
    });
  });

  describe('project expense', () => {
    it('allows an Admin and the owning PM', async () => {
      const { access } = build(OWNED);
      expect(await access.canDownload(user('ADMIN'), attachment)).toBe(true);
      expect(
        await access.canDownload(user('PROJECT_MANAGER', 'owner'), attachment),
      ).toBe(true);
    });

    it('denies another PM, a Worker and a Viewer', async () => {
      const { access } = build(OWNED);
      expect(
        await access.canDownload(user('PROJECT_MANAGER', 'other'), attachment),
      ).toBe(false);
      expect(
        await access.canDownload(user('WORKER', 'owner'), attachment),
      ).toBe(false);
      expect(
        await access.canDownload(user('VIEWER', 'owner'), attachment),
      ).toBe(false);
    });

    it('denies everyone when the project is archived', async () => {
      const { access } = build({
        projectId: 'p1',
        project: { ownerId: 'owner', isArchived: true },
      });
      expect(await access.canDownload(user('ADMIN'), attachment)).toBe(false);
      expect(
        await access.canDownload(user('PROJECT_MANAGER', 'owner'), attachment),
      ).toBe(false);
    });
  });
});
