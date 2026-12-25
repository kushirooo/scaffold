export type ImpactStatus = 'PENDING' | 'VERIFIED';

export type ImpactAction =
  | 'CREATED'
  | 'UPDATED'
  | 'VERIFIED'
  | 'UNVERIFIED'
  | 'DELETED'
  | 'FILE_ADDED'
  | 'FILE_REMOVED';

export interface ImpactFile {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface ImpactFieldChange {
  field: string;
  from: unknown;
  to: unknown;
}

export interface ImpactEntry {
  id: string;
  projectId: string;
  occurredOn: string;
  title: string;
  description: string | null;
  beneficiaries: number | null;
  hoursWorked: number | null;
  fundsRaised: number | null;
  status: ImpactStatus;
  verifiedByName: string | null;
  verifiedAt: string | null;
  files: ImpactFile[];
  createdByName: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ImpactEntryReview extends ImpactEntry {
  projectName: string;
}

export interface ImpactTotals {
  beneficiaries: number | null;
  hoursWorked: number | null;
  fundsRaised: number | null;
  entryCount: number;
}

export interface PublicImpactEntry {
  id: string;
  occurredOn: string;
  title: string;
  description: string | null;
  beneficiaries: number | null;
  hoursWorked: number | null;
  fundsRaised: number | null;
  verifiedAt: string;
  files: ImpactFile[];
}

export interface PublicImpact {
  totals: ImpactTotals;
  entries: PublicImpactEntry[];
  lastChangedAt: string | null;
}

export interface ImpactLogEntry {
  id: string;
  entryId: string;
  entryTitle: string;
  action: ImpactAction;
  changes: ImpactFieldChange[];
  actorName: string;
  actorRole: string;
  createdAt: string;
}

export interface PublicImpactLogEntry {
  at: string;
  action: ImpactAction;
  entryTitle: string;
  changes: ImpactFieldChange[];
  actorRole: string;
}

export interface CreateImpactEntryInput {
  occurredOn: string;
  title: string;
  description?: string | null;
  beneficiaries?: number | null;
  hoursWorked?: number | null;
  fundsRaised?: number | null;
}

export type UpdateImpactEntryInput = Partial<CreateImpactEntryInput>;