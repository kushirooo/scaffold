import { toDateOnly } from '../common/date.js';
import type { Prisma } from '../generated/prisma/client.js';

const imageSelect = {
  id: true,
  fileName: true,
  mimeType: true,
  sizeBytes: true,
  caption: true,
  createdAt: true,
} satisfies Prisma.AttachmentSelect;

export const galleryListingInclude = {
  project: { select: { name: true, status: true } },
  images: {
    where: { kind: 'GALLERY_IMAGE' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: imageSelect,
  },
} satisfies Prisma.GalleryListingInclude;

export const galleryReviewInclude = {
  ...galleryListingInclude,
  project: {
    select: { name: true, status: true, owner: { select: { fullName: true } } },
  },
} satisfies Prisma.GalleryListingInclude;

export type Listing = Prisma.GalleryListingGetPayload<{
  include: typeof galleryListingInclude;
}>;
type ReviewListing = Prisma.GalleryListingGetPayload<{
  include: typeof galleryReviewInclude;
}>;

export function galleryListing(row: Listing) {
  return {
    id: row.id,
    projectId: row.projectId,
    projectName: row.project.name,
    projectStatus: row.project.status,
    title: row.title,
    summary: row.summary,
    description: row.description,
    category: row.category,
    location: row.location,
    status: row.status,
    isFeatured: row.isFeatured,
    coverImageId: row.coverImageId,
    images: row.images,
    submittedByName: row.submittedByName,
    submittedAt: row.submittedAt,
    decidedByName: row.decidedByName,
    decidedAt: row.decidedAt,
    rejectionReason: row.rejectionReason,
    removedByName: row.removedByName,
    removedAt: row.removedAt,
    removalReason: row.removalReason,
    publishedAt: row.publishedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function galleryReview(row: ReviewListing) {
  return { ...galleryListing(row), ownerName: row.project.owner.fullName };
}

export const publicListingWhere = {
  status: 'APPROVED',
  project: { isArchived: false },
} satisfies Prisma.GalleryListingWhereInput;

export const publicCardSelect = {
  id: true,
  title: true,
  summary: true,
  category: true,
  location: true,
  isFeatured: true,
  coverImageId: true,
  project: { select: { status: true, startDate: true, endDate: true } },
  images: {
    where: { kind: 'GALLERY_IMAGE' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, caption: true },
  },
} satisfies Prisma.GalleryListingSelect;

export const publicDetailSelect = {
  ...publicCardSelect,
  description: true,
  publishedAt: true,
} satisfies Prisma.GalleryListingSelect;

type PublicCard = Prisma.GalleryListingGetPayload<{
  select: typeof publicCardSelect;
}>;
type PublicDetail = Prisma.GalleryListingGetPayload<{
  select: typeof publicDetailSelect;
}>;

function publicImage(image: PublicCard['images'][number]) {
  return { id: image.id, caption: image.caption };
}

export function publicProjectCard(row: PublicCard) {
  const cover =
    row.images.find(({ id }) => id === row.coverImageId) ?? row.images[0];
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    category: row.category,
    location: row.location,
    status:
      row.project.status === 'COMPLETED'
        ? ('COMPLETED' as const)
        : ('ACTIVE' as const),
    startDate: toDateOnly(row.project.startDate),
    endDate: toDateOnly(row.project.endDate),
    isFeatured: row.isFeatured,
    coverImage: cover ? publicImage(cover) : null,
  };
}

export function publicProjectDetail(row: PublicDetail) {
  return {
    ...publicProjectCard(row),
    description: row.description,
    images: row.images.map(publicImage),
    publishedAt: row.publishedAt,
  };
}
