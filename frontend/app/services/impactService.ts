import { apiRequest } from "@/lib/api";
import type {
  CreateImpactEntryInput,
  ImpactEntry,
  ImpactEntryReview,
  ImpactLogEntry,
  ImpactStatus,
  PublicImpact,
  PublicImpactLogEntry,
  UpdateImpactEntryInput,
} from "@/types/impact";

interface ApiMutationResult<T> {
  data: T;
  message: string;
}

function request<T>(
  path: string,
  options: RequestInit = {},
  isPublic = false,
): Promise<{ data: T; message?: string }> {
  return apiRequest(path, {
    ...options,
    credentials: isPublic ? "omit" : undefined,
  });
}

// ---------------------------------------------------------------------------
// Public routes (no cookie)
// ---------------------------------------------------------------------------

export async function getPublicImpact(
  listingId: string,
): Promise<PublicImpact> {
  const res = await request<PublicImpact>(
    `/public/projects/${encodeURIComponent(listingId)}/impact`,
    { method: "GET" },
    true,
  );
  return res.data;
}

export async function getPublicImpactHistory(
  listingId: string,
): Promise<PublicImpactLogEntry[]> {
  const res = await request<PublicImpactLogEntry[]>(
    `/public/projects/${encodeURIComponent(listingId)}/impact/history`,
    { method: "GET" },
    true,
  );
  return res.data;
}

// ---------------------------------------------------------------------------
// PM & Admin project impact routes
// ---------------------------------------------------------------------------

export async function getProjectImpactEntries(
  projectId: string,
): Promise<ImpactEntry[]> {
  const res = await request<ImpactEntry[]>(
    `/projects/${encodeURIComponent(projectId)}/impact-entries`,
    { method: "GET" },
  );
  return res.data;
}

export async function createImpactEntry(
  projectId: string,
  input: CreateImpactEntryInput,
): Promise<ApiMutationResult<ImpactEntry>> {
  const res = await request<ImpactEntry>(
    `/projects/${encodeURIComponent(projectId)}/impact-entries`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  return { data: res.data, message: res.message ?? "Impact entry recorded." };
}

export async function updateImpactEntry(
  entryId: string,
  input: UpdateImpactEntryInput,
): Promise<ApiMutationResult<ImpactEntry>> {
  const res = await request<ImpactEntry>(
    `/impact-entries/${encodeURIComponent(entryId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
  return { data: res.data, message: res.message ?? "Impact entry updated." };
}

export async function deleteImpactEntry(
  entryId: string,
): Promise<ApiMutationResult<{ id: string }>> {
  const res = await request<{ id: string }>(
    `/impact-entries/${encodeURIComponent(entryId)}`,
    {
      method: "DELETE",
    },
  );
  return { data: res.data, message: res.message ?? "Impact entry deleted." };
}

export async function uploadImpactFile(
  entryId: string,
  file: File,
): Promise<ApiMutationResult<ImpactEntry>> {
  const formData = new FormData();
  formData.append("file", file);

  const res = await request<ImpactEntry>(
    `/impact-entries/${encodeURIComponent(entryId)}/files`,
    {
      method: "POST",
      body: formData,
    },
  );
  return { data: res.data, message: res.message ?? "File added." };
}

export async function deleteImpactFile(
  entryId: string,
  attachmentId: string,
): Promise<ApiMutationResult<ImpactEntry>> {
  const res = await request<ImpactEntry>(
    `/impact-entries/${encodeURIComponent(entryId)}/files/${encodeURIComponent(attachmentId)}`,
    { method: "DELETE" },
  );
  return { data: res.data, message: res.message ?? "File removed." };
}

export async function getImpactEntryHistory(
  entryId: string,
): Promise<ImpactLogEntry[]> {
  const res = await request<ImpactLogEntry[]>(
    `/impact-entries/${encodeURIComponent(entryId)}/history`,
    { method: "GET" },
  );
  return res.data;
}

// ---------------------------------------------------------------------------
// Admin moderation routes
// ---------------------------------------------------------------------------

export async function getImpactReviewQueue(
  status: ImpactStatus = "PENDING",
): Promise<ImpactEntryReview[]> {
  const res = await request<ImpactEntryReview[]>(
    `/impact-entries?status=${encodeURIComponent(status)}`,
    { method: "GET" },
  );
  return res.data;
}

export async function verifyImpactEntry(
  entryId: string,
  expectedUpdatedAt: string,
): Promise<ApiMutationResult<ImpactEntry>> {
  const res = await request<ImpactEntry>(
    `/impact-entries/${encodeURIComponent(entryId)}/verify`,
    {
      method: "POST",
      body: JSON.stringify({ expectedUpdatedAt }),
    },
  );
  return { data: res.data, message: res.message ?? "Impact entry verified." };
}

export async function unverifyImpactEntry(
  entryId: string,
  reason: string,
): Promise<ApiMutationResult<ImpactEntry>> {
  const res = await request<ImpactEntry>(
    `/impact-entries/${encodeURIComponent(entryId)}/unverify`,
    {
      method: "POST",
      body: JSON.stringify({ reason }),
    },
  );
  return { data: res.data, message: res.message ?? "Verification removed." };
}
