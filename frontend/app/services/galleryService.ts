import type {
  CreateGalleryListingInput,
  GalleryFilter,
  GalleryListing,
  ListingStatus,
  PublicProjectCard,
  PublicProjectDetail,
  UpdateGalleryListingInput,
} from '@/types/gallery';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? '';

function buildApiUrl(path: string): string {
  const base = API_BASE_URL.replace(/\/+$/, '');
  return `${base}${path}`;
}

async function parseErrorMessage(
  response: Response,
  fallback: string
): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string };
    if (body?.message) return body.message;
  } catch {
    // Keep fallback if response body is not JSON
  }
  return fallback;
}

// ---------- Public routes (§11.11 – §11.12) ----------

export async function getPublicProjects(
  filter: GalleryFilter = 'all'
): Promise<PublicProjectCard[]> {
  const params = new URLSearchParams({ filter });
  const response = await fetch(buildApiUrl(`/public/projects?${params.toString()}`), {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, 'Failed to load public projects.')
    );
  }

  const payload = (await response.json()) as { data: PublicProjectCard[] };
  return payload.data;
}

export async function getPublicProjectDetail(
  listingId: string
): Promise<PublicProjectDetail | null> {
  const response = await fetch(buildApiUrl(`/public/projects/${listingId}`), {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, 'Failed to load project details.')
    );
  }

  const payload = (await response.json()) as { data: PublicProjectDetail };
  return payload.data;
}

// ---------- PM routes (§11.1 – §11.5) ----------

export async function getProjectGalleryListing(
  projectId: string
): Promise<GalleryListing | null> {
  const response = await fetch(
    buildApiUrl(`/projects/${projectId}/gallery-listing`),
    {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, 'Failed to load gallery listing.')
    );
  }

  const payload = (await response.json()) as { data: GalleryListing | null };
  return payload.data ?? null;
}

export async function submitGalleryListing(
  projectId: string,
  input: CreateGalleryListingInput
): Promise<{ message: string; data: GalleryListing }> {
  const response = await fetch(
    buildApiUrl(`/projects/${projectId}/gallery-listing`),
    {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-MARS-CSRF': '1',
      },
      body: JSON.stringify(input),
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, 'Failed to submit gallery listing.')
    );
  }

  return (await response.json()) as { message: string; data: GalleryListing };
}

export async function updateGalleryListing(
  projectId: string,
  input: UpdateGalleryListingInput
): Promise<{ message: string; data: GalleryListing }> {
  const response = await fetch(
    buildApiUrl(`/projects/${projectId}/gallery-listing`),
    {
      method: 'PATCH',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-MARS-CSRF': '1',
      },
      body: JSON.stringify(input),
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, 'Failed to update gallery listing.')
    );
  }

  return (await response.json()) as { message: string; data: GalleryListing };
}

export async function uploadGalleryImage(
  projectId: string,
  file: File,
  caption?: string
): Promise<{ message: string; data: GalleryListing }> {
  const formData = new FormData();
  formData.append('file', file);
  if (caption && caption.trim().length > 0) {
    formData.append('caption', caption.trim());
  }

  const response = await fetch(
    buildApiUrl(`/projects/${projectId}/gallery-listing/images`),
    {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'X-MARS-CSRF': '1',
      },
      body: formData,
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, 'Failed to upload gallery image.')
    );
  }

  return (await response.json()) as { message: string; data: GalleryListing };
}

export async function deleteGalleryImage(
  projectId: string,
  attachmentId: string
): Promise<{ message: string; data: GalleryListing }> {
  const response = await fetch(
    buildApiUrl(
      `/projects/${projectId}/gallery-listing/images/${attachmentId}`
    ),
    {
      method: 'DELETE',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'X-MARS-CSRF': '1',
      },
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, 'Failed to remove gallery image.')
    );
  }

  return (await response.json()) as { message: string; data: GalleryListing };
}

// ---------- Admin & moderation routes (§11.6 – §11.10) ----------

export async function getGalleryListingsByStatus(
  status: ListingStatus = 'PENDING'
): Promise<GalleryListing[]> {
  const params = new URLSearchParams({ status });
  const response = await fetch(
    buildApiUrl(`/gallery-listings?${params.toString()}`),
    {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, 'Failed to load gallery queue.')
    );
  }

  const payload = (await response.json()) as { data: GalleryListing[] };
  return payload.data;
}

export async function approveGalleryListing(
  listingId: string,
  expectedUpdatedAt: string
): Promise<{ message: string; data: GalleryListing }> {
  const response = await fetch(
    buildApiUrl(`/gallery-listings/${listingId}/approve`),
    {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-MARS-CSRF': '1',
      },
      body: JSON.stringify({ expectedUpdatedAt }),
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, 'Failed to approve gallery listing.')
    );
  }

  return (await response.json()) as { message: string; data: GalleryListing };
}

export async function rejectGalleryListing(
  listingId: string,
  expectedUpdatedAt: string,
  reason: string
): Promise<{ message: string; data: GalleryListing }> {
  const response = await fetch(
    buildApiUrl(`/gallery-listings/${listingId}/reject`),
    {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-MARS-CSRF': '1',
      },
      body: JSON.stringify({ expectedUpdatedAt, reason }),
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, 'Failed to reject gallery listing.')
    );
  }

  return (await response.json()) as { message: string; data: GalleryListing };
}

export async function setGalleryListingFeatured(
  listingId: string,
  featured: boolean
): Promise<{ message: string; data: GalleryListing }> {
  const response = await fetch(
    buildApiUrl(`/gallery-listings/${listingId}/feature`),
    {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-MARS-CSRF': '1',
      },
      body: JSON.stringify({ featured }),
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, 'Failed to update featured status.')
    );
  }

  return (await response.json()) as { message: string; data: GalleryListing };
}

export async function removeGalleryListing(
  listingId: string,
  reason?: string
): Promise<{ message: string; data: GalleryListing }> {
  const response = await fetch(
    buildApiUrl(`/gallery-listings/${listingId}/remove`),
    {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-MARS-CSRF': '1',
      },
      body: JSON.stringify(reason ? { reason } : {}),
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, 'Failed to remove gallery listing.')
    );
  }

  return (await response.json()) as { message: string; data: GalleryListing };
}