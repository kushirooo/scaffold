import { Injectable, type OnModuleInit } from '@nestjs/common';
import { AttachmentAccessRegistry } from '../attachments/attachment-access.registry.js';
import type { AttachmentRecord } from '../attachments/attachment.types.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Download access for a `RECEIPT` attachment (Sprint 3 contract 9.2). The
 * expense that links the file decides. The attachments controller already
 * answers 403 for a Viewer and 404 when this returns false.
 *
 * - No live expense links the file (never linked, or soft-deleted): no.
 * - General expense: Admin only.
 * - Project expense: no when the project is archived; otherwise any Admin,
 *   or the PM who owns the project.
 */
@Injectable()
export class ExpenseReceiptAccess implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: AttachmentAccessRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register('RECEIPT', (user, attachment) =>
      this.canDownload(user, attachment),
    );
  }

  async canDownload(
    user: AuthenticatedUser,
    attachment: Pick<AttachmentRecord, 'id'>,
  ): Promise<boolean> {
    const expense = await this.prisma.expense.findFirst({
      where: { receiptId: attachment.id, deletedAt: null },
      select: {
        projectId: true,
        project: { select: { ownerId: true, isArchived: true } },
      },
    });
    if (!expense) {
      return false;
    }

    if (!expense.projectId || !expense.project) {
      return user.role === 'ADMIN';
    }
    if (expense.project.isArchived) {
      return false;
    }
    if (user.role === 'ADMIN') {
      return true;
    }
    return (
      user.role === 'PROJECT_MANAGER' && expense.project.ownerId === user.id
    );
  }
}
