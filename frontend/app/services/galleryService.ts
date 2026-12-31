import { ApiError, apiRequest } from '@/lib/api';
import type {
  CreateGalleryListingInput,
  GalleryFilter,
  GalleryListing,
  ListingStatus,
  PublicProjectCard,
  PublicProjectDetail,
  UpdateGalleryListingInput,
} from '@/types/gallery';

type ReadResponse<T> = { data: T };
type MutationResponse<T> = { message: string; data: T };

// ---------- Public routes (Sprint 4 contract §11.11–§11.12) ----------

export async function getPublicProjects(
  filter: GalleryFilter = 'all',
): Promise<PublicProjectCard[]> {
  const params = new URLSearchParams({ filter });
  const response = await apiRequest<ReadResponse<PublicProjectCard[]>>(
    `/public/projects?${params.toString()}`,
    { credentials: 'omit' },
  );
  return response.data;
}

export async function getPublicProjectDetail(
  listingId: string,
): Promise<PublicProjectDetail | null> {
  try {
    const response = await apiRequest<ReadResponse<PublicProjectDetail>>(
      `/public/projects/${encodeURIComponent(listingId)}`,
      { credentials: 'omit' },
    );
    return response.data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

// ---------- Project manager routes (§11.1–§11.5) ----------

export async function getProjectGalleryListing(
  projectId: string,
): Promise<GalleryListing | null> {
  const response = await apiRequest<ReadResponse<GalleryListing | null>>(
    `/projects/${encodeURIComponent(projectId)}/gallery-listing`,
  );
  return response.data ?? null;
}

export function submitGalleryListing(
  projectId: string,
  input: CreateGalleryListingInput,
): Promise<MutationResponse<GalleryListing>> {
  return apiRequest(`/projects/${encodeURIComponent(projectId)}/gallery-listing`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateGalleryListing(
  projectId: string,
  input: UpdateGalleryListingInput,
): Promise<MutationResponse<GalleryListing>> {
  return apiRequest(`/projects/${encodeURIComponent(projectId)}/gallery-listing`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function uploadGalleryImage(
  projectId: string,
  file: File,
  caption?: string,
): Promise<MutationResponse<GalleryListing>> {
  const formData = new FormData();
  formData.append('file', file);
  if (caption?.trim()) formData.append('caption', caption.trim());
  return apiRequest(
    `/projects/${encodeURIComponent(projectId)}/gallery-listing/images`,
    { method: 'POST', body: formData },
  );
}

export function deleteGalleryImage(
  projectId: string,
  attachmentId: string,
): Promise<MutationResponse<GalleryListing>> {
  return apiRequest(
    `/projects/${encodeURIComponent(projectId)}/gallery-listing/images/${encodeURIComponent(attachmentId)}`,
    { method: 'DELETE' },
  );
}

// ---------- Admin and moderation routes (§11.6–§11.10) ----------

export async function getGalleryListingsByStatus(
  status: ListingStatus = 'PENDING',
): Promise<GalleryListing[]> {
  const params = new URLSearchParams({ status });
  const response = await apiRequest<ReadResponse<GalleryListing[]>>(
    `/gallery-listings?${params.toString()}`,
  );
  return response.data;
}

export function approveGalleryListing(
  listingId: string,
  expectedUpdatedAt: string,
): Promise<MutationResponse<GalleryListing>> {
  return apiRequest(`/gallery-listings/${encodeURIComponent(listingId)}/approve`, {
    method: 'POST',
    body: JSON.stringify({ expectedUpdatedAt }),
  });
}

export function rejectGalleryListing(
  listingId: string,
  expectedUpdatedAt: string,
  reason: string,
): Promise<MutationResponse<GalleryListing>> {
  return apiRequest(`/gallery-listings/${encodeURIComponent(listingId)}/reject`, {
    method: 'POST',
    body: JSON.stringify({ expectedUpdatedAt, reason }),
  });
}

export function setGalleryListingFeatured(
  listingId: string,
  featured: boolean,
): Promise<MutationResponse<GalleryListing>> {
  return apiRequest(`/gallery-listings/${encodeURIComponent(listingId)}/feature`, {
    method: 'POST',
    body: JSON.stringify({ featured }),
  });
}

export function removeGalleryListing(
  listingId: string,
  reason?: string,
): Promise<MutationResponse<GalleryListing>> {
  return apiRequest(`/gallery-listings/${encodeURIComponent(listingId)}/remove`, {
    method: 'POST',
    body: JSON.stringify(reason ? { reason } : {}),
  });
}
