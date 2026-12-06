import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import { isDateBefore, toDateOnly, todayInTimeZone } from '../common/date.js';
import { Prisma } from '../generated/prisma/client.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateEquipmentAssignmentDto } from './dto/create-equipment-assignment.dto.js';
import type { CreateEquipmentDto } from './dto/create-equipment.dto.js';
import type { ListEquipmentQueryDto } from './dto/list-equipment-query.dto.js';
import type { UpdateEquipmentDto } from './dto/update-equipment.dto.js';
import type { UpdateEquipmentStatusDto } from './dto/update-equipment-status.dto.js';
import {
  isEquipmentOverdue,
  isValidEquipmentStatusTransition,
  summarizeEquipment,
} from './equipment.rules.js';
import type {
  ApiEquipmentStatus,
  EquipmentAssignmentResponse,
  EquipmentInventoryResponse,
  EquipmentResponse,
  EquipmentStatusHistoryResponse,
  EquipmentTypeResponse,
} from './equipment.types.js';

const ASSIGNMENT_INCLUDE = {
  project: { select: { id: true, name: true, ownerId: true } },
} as const;

const EQUIPMENT_DETAIL_INCLUDE = {
  type: true,
  assignments: {
    where: { returnedAt: null },
    orderBy: [{ checkoutDate: 'desc' }, { createdAt: 'desc' }],
    take: 1,
    include: ASSIGNMENT_INCLUDE,
  },
} satisfies Prisma.EquipmentInclude;

type EquipmentRecord = Prisma.EquipmentGetPayload<{
  include: typeof EQUIPMENT_DETAIL_INCLUDE;
}>;

type AssignmentRecord = Prisma.EquipmentAssignmentGetPayload<{
  include: typeof ASSIGNMENT_INCLUDE;
}>;

function notFound(): never {
  throw apiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'The item was not found.');
}

function badRequest(code: string, message: string): never {
  throw apiError(HttpStatus.BAD_REQUEST, code, message);
}

function conflict(code: string, message: string): never {
  throw apiError(HttpStatus.CONFLICT, code, message);
}

function notAvailable(): never {
  conflict('EQUIPMENT_NOT_AVAILABLE', 'This equipment is not available.');
}

function dateFromInput(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function isPrismaCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === code
  );
}

@Injectable()
export class EquipmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
    private readonly config: ConfigService,
  ) {}

  async list(
    query: ListEquipmentQueryDto,
  ): Promise<EquipmentInventoryResponse> {
    const all = await this.prisma.equipment.findMany({
      include: EQUIPMENT_DETAIL_INCLUDE,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    const today = this.today();
    const summary = summarizeEquipment(
      all.map((record) => ({
        type: record.type.name,
        status: record.status,
        quantity: record.quantity,
      })),
    );

    const visible = all.filter((record) => {
      if (query.status && record.status !== query.status) return false;
      if (
        query.type &&
        record.type.name.toLocaleLowerCase('en-US') !==
          query.type.trim().toLocaleLowerCase('en-US')
      ) {
        return false;
      }
      return true;
    });

    return {
      items: visible.map((record) => this.toEquipmentResponse(record, today)),
      summary,
    };
  }

  async create(
    user: AuthenticatedUser,
    input: CreateEquipmentDto,
  ): Promise<EquipmentResponse> {
    const record = await this.prisma.$transaction(async (tx) => {
      const type = await tx.equipmentType.findFirst({
        where: { name: { equals: input.type.trim(), mode: 'insensitive' } },
      });
      if (!type) {
        badRequest(
          'EQUIPMENT_TYPE_NOT_FOUND',
          'Choose an equipment type from the available type list.',
        );
      }

      const equipment = await tx.equipment.create({
        data: {
          name: input.name.trim(),
          typeId: type.id,
          location: input.location.trim(),
          quantity: input.quantity ?? 1,
          unitCost: input.unitCost ?? 0,
          status: 'AVAILABLE',
        },
      });
      await tx.equipmentStatusHistory.create({
        data: {
          equipmentId: equipment.id,
          fromStatus: null,
          toStatus: 'AVAILABLE',
          changedById: user.id,
          changedByName: user.fullName,
          notes: 'Equipment added to inventory.',
        },
      });
      return tx.equipment.findUniqueOrThrow({
        where: { id: equipment.id },
        include: EQUIPMENT_DETAIL_INCLUDE,
      });
    });

    return this.toEquipmentResponse(record, this.today());
  }

  async update(
    user: AuthenticatedUser,
    equipmentId: string,
    input: UpdateEquipmentDto,
  ): Promise<EquipmentResponse> {
    if (Object.values(input).every((value) => value === undefined)) {
      badRequest('VALIDATION_FAILED', 'Provide at least one field to update.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.equipment.findUnique({
        where: { id: equipmentId },
        include: EQUIPMENT_DETAIL_INCLUDE,
      });
      if (!current) notFound();
      this.assertNotAssignedElsewhere(user, current);
      if (
        current.status === 'IN_USE' &&
        ((input.quantity !== undefined &&
          input.quantity !== current.quantity) ||
          (input.unitCost !== undefined &&
            input.unitCost !== Number(current.unitCost)))
      ) {
        conflict(
          'EQUIPMENT_ASSIGNED',
          'Quantity and unit cost cannot be changed while equipment is assigned.',
        );
      }

      const data: Prisma.EquipmentUncheckedUpdateManyInput = {};
      if (input.name !== undefined) data.name = input.name.trim();
      if (input.location !== undefined) data.location = input.location.trim();
      if (input.quantity !== undefined) data.quantity = input.quantity;
      if (input.unitCost !== undefined) data.unitCost = input.unitCost;
      if (input.type !== undefined) {
        const type = await tx.equipmentType.findFirst({
          where: { name: { equals: input.type.trim(), mode: 'insensitive' } },
        });
        if (!type) {
          badRequest(
            'EQUIPMENT_TYPE_NOT_FOUND',
            'Choose an equipment type from the available type list.',
          );
        }
        data.typeId = type.id;
      }

      const changed = await tx.equipment.updateMany({
        where: {
          id: equipmentId,
          status: current.status,
          updatedAt: current.updatedAt,
        },
        data,
      });
      if (changed.count !== 1) {
        conflict(
          'EQUIPMENT_STATUS_CHANGED',
          'Equipment status changed in another request. Refresh and try again.',
        );
      }
      return tx.equipment.findUniqueOrThrow({
        where: { id: equipmentId },
        include: EQUIPMENT_DETAIL_INCLUDE,
      });
    });
    return this.toEquipmentResponse(updated, this.today());
  }

  async assign(
    user: AuthenticatedUser,
    equipmentId: string,
    input: CreateEquipmentAssignmentDto,
  ): Promise<EquipmentResponse> {
    const today = this.today();
    const checkoutDate = input.checkoutDate ?? today;

    if (isDateBefore(today, checkoutDate)) {
      badRequest(
        'INVALID_CHECKOUT_DATE',
        'Checkout date cannot be in the future.',
      );
    }
    if (
      input.expectedReturnDate &&
      isDateBefore(input.expectedReturnDate, checkoutDate)
    ) {
      badRequest(
        'INVALID_RETURN_DATE',
        'Expected return date cannot be before the checkout date.',
      );
    }

    const project = await this.prisma.project.findFirst({
      where: { id: input.projectId, ownerId: user.id, isArchived: false },
      select: { id: true, name: true },
    });
    if (!project) {
      badRequest('INVALID_PROJECT', 'Select a project that you manage.');
    }

    try {
      return await this.assignInTransaction(
        user,
        equipmentId,
        input,
        project.name,
        checkoutDate,
        today,
      );
    } catch (error) {
      if (isPrismaCode(error, 'P2002')) notAvailable();
      throw error;
    }
  }

  private async assignInTransaction(
    user: AuthenticatedUser,
    equipmentId: string,
    input: CreateEquipmentAssignmentDto,
    projectName: string,
    checkoutDate: string,
    today: string,
  ): Promise<EquipmentResponse> {
    const record = await this.prisma.$transaction(async (tx) => {
      const current = await tx.equipment.findUnique({
        where: { id: equipmentId },
      });
      if (!current) notFound();
      if (current.status !== 'AVAILABLE') {
        notAvailable();
      }

      const changed = await tx.equipment.updateMany({
        where: { id: equipmentId, status: 'AVAILABLE' },
        data: { status: 'IN_USE', maintenanceNotes: null },
      });
      if (changed.count !== 1) {
        notAvailable();
      }

      await tx.equipmentAssignment.create({
        data: {
          equipmentId,
          projectId: input.projectId,
          checkedOutById: user.id,
          checkedOutByName: user.fullName,
          checkoutDate: dateFromInput(checkoutDate),
          expectedReturnDate: input.expectedReturnDate
            ? dateFromInput(input.expectedReturnDate)
            : null,
        },
      });
      await tx.equipmentStatusHistory.create({
        data: {
          equipmentId,
          fromStatus: 'AVAILABLE',
          toStatus: 'IN_USE',
          changedById: user.id,
          changedByName: user.fullName,
          notes: `Assigned to project ${projectName}.`,
        },
      });

      return tx.equipment.findUniqueOrThrow({
        where: { id: equipmentId },
        include: EQUIPMENT_DETAIL_INCLUDE,
      });
    });

    return this.toEquipmentResponse(record, today);
  }

  async assignmentHistory(
    equipmentId: string,
  ): Promise<EquipmentAssignmentResponse[]> {
    await this.findEquipment(equipmentId);
    const assignments = await this.prisma.equipmentAssignment.findMany({
      where: { equipmentId },
      include: ASSIGNMENT_INCLUDE,
      orderBy: [{ checkoutDate: 'desc' }, { createdAt: 'desc' }],
    });
    return assignments.map((assignment) =>
      this.toAssignmentResponse(assignment),
    );
  }

  async statusHistory(
    equipmentId: string,
  ): Promise<EquipmentStatusHistoryResponse[]> {
    await this.findEquipment(equipmentId);
    const history = await this.prisma.equipmentStatusHistory.findMany({
      where: { equipmentId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return history.map((event) => ({
      id: event.id,
      equipmentId: event.equipmentId,
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      notes: event.notes,
      changedBy: event.changedById,
      changedByName: event.changedByName,
      createdAt: event.createdAt.toISOString(),
    }));
  }

  async updateStatus(
    user: AuthenticatedUser,
    equipmentId: string,
    input: UpdateEquipmentStatusDto,
  ): Promise<{ item: EquipmentResponse; unchanged: boolean }> {
    if (input.status === 'IN_USE') {
      badRequest(
        'STATUS_NOT_ALLOWED',
        'Set the status to Available, Maintenance or Decommissioned. To put equipment in use, assign it to a project.',
      );
    }
    const notes = input.notes?.trim() || null;
    const result = await this.prisma.$transaction(async (tx) => {
      const current = await tx.equipment.findUnique({
        where: { id: equipmentId },
        include: EQUIPMENT_DETAIL_INCLUDE,
      });
      if (!current) notFound();

      if (current.status === input.status) {
        return { record: current, unchanged: true };
      }
      this.assertNotAssignedElsewhere(user, current);
      this.assertStatusTransition(current.status, input.status);

      if (current.status === 'IN_USE') {
        const open = current.assignments[0];
        const returned = open
          ? await tx.equipmentAssignment.updateMany({
              where: { id: open.id, equipmentId, returnedAt: null },
              data: {
                returnedAt: new Date(),
                returnedById: user.id,
                returnedByName: user.fullName,
              },
            })
          : { count: 0 };
        if (returned.count !== 1) {
          conflict(
            'ASSIGNMENT_STATE_MISMATCH',
            'The active equipment assignment could not be closed. Refresh and try again.',
          );
        }
      }

      const changed = await tx.equipment.updateMany({
        where: { id: equipmentId, status: current.status },
        data: {
          status: input.status,
          maintenanceNotes: input.status === 'MAINTENANCE' ? notes : null,
        },
      });
      if (changed.count !== 1) {
        conflict(
          'EQUIPMENT_STATUS_CHANGED',
          'Equipment status changed in another request. Refresh and try again.',
        );
      }

      await tx.equipmentStatusHistory.create({
        data: {
          equipmentId,
          fromStatus: current.status,
          toStatus: input.status,
          changedById: user.id,
          changedByName: user.fullName,
          notes,
        },
      });

      const record = await tx.equipment.findUniqueOrThrow({
        where: { id: equipmentId },
        include: EQUIPMENT_DETAIL_INCLUDE,
      });
      return { record, unchanged: false };
    });

    return {
      item: this.toEquipmentResponse(result.record, this.today()),
      unchanged: result.unchanged,
    };
  }

  async listTypes(): Promise<EquipmentTypeResponse[]> {
    const types = await this.prisma.equipmentType.findMany({
      include: { _count: { select: { equipment: true } } },
      orderBy: { name: 'asc' },
    });
    return types.map((type) => ({
      id: type.id,
      name: type.name,
      usageCount: type._count.equipment,
    }));
  }

  async createType(name: string): Promise<EquipmentTypeResponse> {
    const canonicalName = name.trim();
    const normalizedName = canonicalName.toLocaleLowerCase('en-US');

    try {
      const type = await this.prisma.$transaction(async (tx) => {
        // Serialize same-name requests so case-insensitive duplicates cannot
        // slip through between the lookup and insert.
        await tx.$queryRaw`
          SELECT pg_advisory_xact_lock(hashtextextended(${normalizedName}, 0)) IS NULL
        `;
        const existing = await tx.equipmentType.findFirst({
          where: { name: { equals: canonicalName, mode: 'insensitive' } },
        });
        if (existing) {
          conflict(
            'EQUIPMENT_TYPE_EXISTS',
            'An equipment type with this name already exists.',
          );
        }
        return tx.equipmentType.create({ data: { name: canonicalName } });
      });

      return { id: type.id, name: type.name, usageCount: 0 };
    } catch (error) {
      if (isPrismaCode(error, 'P2002')) {
        conflict(
          'EQUIPMENT_TYPE_EXISTS',
          'An equipment type with this name already exists.',
        );
      }
      throw error;
    }
  }

  async deleteType(typeId: string): Promise<void> {
    const type = await this.prisma.equipmentType.findUnique({
      where: { id: typeId },
      include: { _count: { select: { equipment: true } } },
    });
    if (!type) notFound();
    if (type._count.equipment > 0) {
      conflict(
        'EQUIPMENT_TYPE_IN_USE',
        'An equipment type can only be deleted when no equipment uses it.',
      );
    }

    try {
      await this.prisma.equipmentType.delete({ where: { id: typeId } });
    } catch (error) {
      if (isPrismaCode(error, 'P2025')) notFound();
      if (isPrismaCode(error, 'P2003')) {
        conflict(
          'EQUIPMENT_TYPE_IN_USE',
          'An equipment type can only be deleted when no equipment uses it.',
        );
      }
      throw error;
    }
  }

  async projectCost(user: AuthenticatedUser, projectId: string) {
    await this.projectAccess.requireProjectManager(user, projectId);
    const assignments = await this.prisma.equipmentAssignment.findMany({
      where: { projectId, returnedAt: null },
      include: { equipment: { select: { quantity: true, unitCost: true } } },
    });
    const assignedQuantity = assignments.reduce(
      (total, assignment) => total + assignment.equipment.quantity,
      0,
    );
    const equipmentCost = assignments.reduce(
      (total, assignment) =>
        total +
        Number(assignment.equipment.unitCost) * assignment.equipment.quantity,
      0,
    );
    return {
      projectId,
      assignedQuantity,
      equipmentCost: Number(equipmentCost.toFixed(2)),
    };
  }

  private async findEquipment(id: string): Promise<EquipmentRecord> {
    const equipment = await this.prisma.equipment.findUnique({
      where: { id },
      include: EQUIPMENT_DETAIL_INCLUDE,
    });
    if (!equipment) notFound();
    return equipment;
  }

  private toEquipmentResponse(
    record: EquipmentRecord,
    today: string,
  ): EquipmentResponse {
    const currentAssignment = record.assignments[0]
      ? this.toAssignmentResponse(record.assignments[0])
      : null;
    const expectedReturnDate = currentAssignment?.expectedReturnDate ?? null;
    const isOverdue = isEquipmentOverdue(
      record.status,
      expectedReturnDate,
      today,
    );

    return {
      id: record.id,
      name: record.name,
      type: record.type.name,
      typeId: record.typeId,
      quantity: record.quantity,
      unitCost: Number(record.unitCost),
      location: record.location,
      status: record.status,
      maintenanceNotes: record.maintenanceNotes,
      isOverdue,
      currentAssignment,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  private toAssignmentResponse(
    assignment: AssignmentRecord,
  ): EquipmentAssignmentResponse {
    return {
      id: assignment.id,
      equipmentId: assignment.equipmentId,
      projectId: assignment.projectId,
      projectName: assignment.project.name,
      projectOwnerId: assignment.project.ownerId,
      checkedOutBy: assignment.checkedOutById,
      checkedOutByName: assignment.checkedOutByName,
      checkoutDate: toDateOnly(assignment.checkoutDate),
      expectedReturnDate: assignment.expectedReturnDate
        ? toDateOnly(assignment.expectedReturnDate)
        : null,
      returnedAt: assignment.returnedAt?.toISOString() ?? null,
      returnedBy: assignment.returnedById,
      returnedByName: assignment.returnedByName,
      createdAt: assignment.createdAt.toISOString(),
    };
  }

  private assertNotAssignedElsewhere(
    user: AuthenticatedUser,
    record: EquipmentRecord,
  ): void {
    const assignment = record.assignments[0];
    if (
      record.status === 'IN_USE' &&
      assignment &&
      assignment.project.ownerId !== user.id
    ) {
      throw apiError(
        HttpStatus.FORBIDDEN,
        'EQUIPMENT_ASSIGNED_ELSEWHERE',
        'Only the manager of the project using this equipment can change it.',
      );
    }
  }

  private assertStatusTransition(
    current: ApiEquipmentStatus,
    next: ApiEquipmentStatus,
  ): void {
    if (!isValidEquipmentStatusTransition(current, next)) {
      conflict(
        'INVALID_EQUIPMENT_STATUS_TRANSITION',
        `Equipment cannot move from ${current} to ${next}.`,
      );
    }
  }

  private today(): string {
    return todayInTimeZone(
      this.config.get<string>('APP_TIMEZONE') ?? 'Asia/Kuala_Lumpur',
    );
  }
}
