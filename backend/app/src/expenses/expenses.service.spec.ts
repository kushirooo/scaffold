import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { AttachmentsService } from '../attachments/attachments.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { ProjectAccessService } from '../projects/project-access.service.js';
import { EXPENSE_CHANGED } from './expense-events.js';
import { ExpensesService } from './expenses.service.js';

function build(emitAsync: ReturnType<typeof vi.fn>): ExpensesService {
  return new ExpensesService(
    {} as PrismaService,
    {} as ProjectAccessService,
    {} as ConfigService,
    { emitAsync } as unknown as EventEmitter2,
    {} as AttachmentsService,
  );
}

describe('ExpensesService.emitChanged', () => {
  afterEach(() => vi.restoreAllMocks());

  it('emits the payload', async () => {
    const emitAsync = vi.fn().mockResolvedValue([]);
    await build(emitAsync).emitChanged(
      { id: 'e1', projectId: 'p1' },
      'CREATED',
    );
    expect(emitAsync).toHaveBeenCalledWith(EXPENSE_CHANGED, {
      expenseId: 'e1',
      projectId: 'p1',
      change: 'CREATED',
    });
  });

  it('logs a listener failure without the message and does not throw', async () => {
    const logged: string[] = [];
    vi.spyOn(Logger.prototype, 'error').mockImplementation((message) => {
      logged.push(String(message));
    });
    const emitAsync = vi
      .fn()
      .mockRejectedValue(new TypeError('secret description text'));

    await expect(
      build(emitAsync).emitChanged({ id: 'e1', projectId: null }, 'DELETED'),
    ).resolves.toBeUndefined();

    expect(logged).toHaveLength(1);
    expect(logged[0]).toContain('expense.changed');
    expect(logged[0]).toContain('e1');
    expect(logged[0]).toContain('TypeError');
    expect(logged[0]).not.toContain('secret');
  });
});
