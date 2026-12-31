import type {
  GalleryCategory,
  GalleryFilter,
  ListingStatus,
  PublicProjectStatus,
} from '@/types/gallery';

export const MAX_GALLERY_IMAGES = 6;
export const MAX_FEATURED_PROJECTS = 6;
export const MAX_GALLERY_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const GALLERY_CATEGORY_LABELS: Record<GalleryCategory, string> = {
  RESIDENTIAL: 'Residential',
  EDUCATION: 'Education',
  HEALTHCARE: 'Healthcare',
  INFRASTRUCTURE: 'Infrastructure',
  COMMERCIAL: 'Commercial',
  INDUSTRIAL: 'Industrial',
  OTHER: 'Other',
};

export const LISTING_STATUS_LABELS: Record<ListingStatus, string> = {
  PENDING: 'Waiting for approval',
  APPROVED: 'Published',
  REJECTED: 'Rejected',
  REMOVED: 'Removed',
};

export const PUBLIC_PROJECT_STATUS_LABELS: Record<PublicProjectStatus, string> = {
  ACTIVE: 'Active',
  COMPLETED: 'Completed',
};

export const GALLERY_FILTER_LABELS: Record<GalleryFilter, string> = {
  all: 'All',
  active: 'Active Projects',
  completed: 'Recently Completed',
  featured: 'Featured Projects',
};

export const GALLERY_FILTER_OPTIONS: GalleryFilter[] = [
  'all',
  'active',
  'completed',
  'featured',
];

export const GALLERY_CATEGORY_OPTIONS: GalleryCategory[] = [
  'RESIDENTIAL',
  'EDUCATION',
  'HEALTHCARE',
  'INFRASTRUCTURE',
  'COMMERCIAL',
  'INDUSTRIAL',
  'OTHER',
];

export function getListingStatusStyles(status: ListingStatus): string {
  switch (status) {
    case 'APPROVED':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'PENDING':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'REJECTED':
      return 'bg-red-100 text-red-800 border-red-200';
    case 'REMOVED':
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function getPublicStatusStyles(status: PublicProjectStatus): string {
  switch (status) {
    case 'COMPLETED':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'ACTIVE':
    default:
      return 'bg-blue-100 text-blue-800 border-blue-200';
  }
}

export function getPublicFileUrl(
  attachmentId: string,
  baseUrl: string = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000',
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/public/files/${encodeURIComponent(attachmentId)}`;
}

export function formatGalleryDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(dateStr.length === 10 ? { timeZone: 'UTC' } : {}),
  });
}

export function formatListingStatusLine(
  status: ListingStatus,
  rejectionReason?: string | null
): string {
  if (status === 'REJECTED' && rejectionReason) {
    return `Rejected: ${rejectionReason}`;
  }
  return LISTING_STATUS_LABELS[status];
}
