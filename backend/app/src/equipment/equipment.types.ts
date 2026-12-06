import type { EquipmentStatus } from '../generated/prisma/client.js';

export const EQUIPMENT_STATUSES = [
  'AVAILABLE',
  'IN_USE',
  'MAINTENANCE',
  'DECOMMISSIONED',
] as const satisfies readonly EquipmentStatus[];

export type ApiEquipmentStatus = (typeof EQUIPMENT_STATUSES)[number];

export interface EquipmentAssignmentResponse {
  id: string;
  equipmentId: string;
  projectId: string;
  projectName: string;
  projectOwnerId: string;
  checkedOutBy: string;
  checkedOutByName: string;
  checkoutDate: string;
  expectedReturnDate: string | null;
  returnedAt: string | null;
  returnedBy: string | null;
  returnedByName: string | null;
  createdAt: string;
}

export interface EquipmentResponse {
  id: string;
  name: string;
  type: string;
  typeId: string;
  quantity: number;
  unitCost: number;
  location: string;
  status: ApiEquipmentStatus;
  maintenanceNotes: string | null;
  isOverdue: boolean;
  currentAssignment: EquipmentAssignmentResponse | null;
  createdAt: string;
  updatedAt: string;
}

export interface EquipmentTypeResponse {
  id: string;
  name: string;
  usageCount: number;
}

export interface EquipmentSummaryRow {
  type: string;
  /** Number of equipment records of this type (all statuses). */
  items: number;
  total: number;
  available: number;
  inUse: number;
  maintenance: number;
  decommissioned: number;
}

export interface EquipmentInventoryResponse {
  items: EquipmentResponse[];
  summary: EquipmentSummaryRow[];
}

export interface EquipmentStatusHistoryResponse {
  id: string;
  equipmentId: string;
  fromStatus: ApiEquipmentStatus | null;
  toStatus: ApiEquipmentStatus;
  notes: string | null;
  changedBy: string;
  changedByName: string;
  createdAt: string;
}
