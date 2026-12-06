/**
 * US07 equipment DTOs. These types follow Sprint 2 API Contract v1.3,
 * sections 9 and 12.3–12.4.
 */

export type EquipmentStatus =
  'AVAILABLE' | 'IN_USE' | 'MAINTENANCE' | 'DECOMMISSIONED';

export interface EquipmentAssignment {
  id: string;
  equipmentId: string;
  projectId: string;
  projectName: string;
  checkedOutBy: string;
  checkedOutByName: string;
  /** Owner of the project the equipment is checked out to. */
  projectOwnerId: string;
  checkoutDate: string;
  expectedReturnDate: string | null;
  returnedAt: string | null;
  returnedBy: string | null;
  returnedByName: string | null;
  createdAt: string;
}

export interface EquipmentStatusHistory {
  id: string;
  equipmentId: string;
  fromStatus: EquipmentStatus | null;
  toStatus: EquipmentStatus;
  notes: string | null;
  changedBy: string;
  changedByName: string;
  createdAt: string;
}

export interface Equipment {
  id: string;
  name: string;
  type: string;
  typeId: string;
  quantity: number;
  unitCost: number;
  location: string;
  status: EquipmentStatus;
  maintenanceNotes: string | null;
  isOverdue: boolean;
  currentAssignment: EquipmentAssignment | null;
  createdAt: string;
  updatedAt: string;
}

export interface EquipmentTypeSummary {
  type: string;
  /** Number of equipment records. The counts below are unit (quantity) sums. */
  items: number;
  total: number;
  available: number;
  inUse: number;
  maintenance: number;
  decommissioned: number;
}

export interface EquipmentInventory {
  items: Equipment[];
  summary: EquipmentTypeSummary[];
}

/** POST /equipment request body. The initial status is always AVAILABLE; it cannot be set here. */
export interface CreateEquipmentInput {
  name: string;
  type: string;
  location: string;
  quantity: number;
  unitCost: number;
}

/** PATCH /equipment/:equipmentId request body. */
export type UpdateEquipmentInput = Partial<CreateEquipmentInput>;

export interface EquipmentMutationResult {
  message: string;
  data: Equipment;
}

/** POST /equipment/:equipmentId/assignments request body (US07-F3). */
export interface CreateEquipmentAssignmentInput {
  projectId: string;
  checkoutDate?: string;
  expectedReturnDate?: string;
}

/**
 * Equipment type from the standalone equipment type catalog.
 * usageCount is the number of equipment records using the type.
 */
export interface EquipmentType {
  id: string;
  name: string;
  usageCount: number;
}

/** POST /equipment/types request body. */
export interface CreateEquipmentTypeInput {
  name: string;
}
