import { toDateOnly } from '../common/date.js';
import { publicListingWhere } from '../gallery/gallery-mappers.js';
import type { ImpactEntry, Prisma } from '../generated/prisma/client.js';

export const impactInclude = {
  files: {
    where: { kind: 'IMPACT_REPORT' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, fileName: true, mimeType: true, sizeBytes: true },
  },
} satisfies Prisma.ImpactEntryInclude;

export const publicImpactWhere = {
  deletedAt: null,
  status: 'VERIFIED',
  project: { isArchived: false, galleryListing: { is: publicListingWhere } },
} satisfies Prisma.ImpactEntryWhereInput;

export type EntryWithFiles = Prisma.ImpactEntryGetPayload<{
  include: typeof impactInclude;
}>;

export function impactFields(row: ImpactEntry) {
  return {
    occurredOn: toDateOnly(row.occurredOn),
    title: row.title,
    description: row.description,
    beneficiaries: row.beneficiaries,
    hoursWorked: row.hoursWorked,
    fundsRaised: row.fundsRaised?.toNumber() ?? null,
  };
}

export function publicImpactEntry(row: EntryWithFiles) {
  return {
    id: row.id,
    ...impactFields(row),
    verifiedAt: row.verifiedAt,
    files: row.files,
  };
}

export function impactEntry(row: EntryWithFiles) {
  return {
    ...publicImpactEntry(row),
    projectId: row.projectId,
    status: row.status,
    verifiedByName: row.verifiedByName,
    createdByName: row.createdByName,
    updatedByName: row.updatedByName,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
