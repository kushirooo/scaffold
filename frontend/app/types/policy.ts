/** Values match the US12 PolicyCategory and PolicyStatus contract enums. */
export type PolicyCategory =
  | 'SAFETY'
  | 'QUALITY'
  | 'HR'
  | 'FINANCE'
  | 'PROJECT_DELIVERY'
  | 'GENERAL';

export const POLICY_CATEGORY_LABELS: Record<PolicyCategory, string> = {
  SAFETY: 'Safety',
  QUALITY: 'Quality',
  HR: 'HR & staff',
  FINANCE: 'Finance & expenses',
  PROJECT_DELIVERY: 'Project delivery',
  GENERAL: 'General',
};

export type PolicyStatus = 'DRAFT' | 'PUBLISHED';
export type PolicyImageReadStatus = 'PENDING' | 'DONE' | 'FAILED' | 'SKIPPED';

export const POLICY_IMAGE_READ_STATUS_LABELS: Record<PolicyImageReadStatus, string> = {
  PENDING: 'Reading',
  DONE: 'Read',
  FAILED: 'Could not read',
  SKIPPED: 'Not read (AI off)',
};

export interface PolicyImage {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  caption: string | null;
  readStatus: PolicyImageReadStatus;
  createdAt: string;
}

/** Full detail shape returned by `GET /policies/:policyId`. */
export interface Policy {
  id: string;
  title: string;
  category: PolicyCategory;
  body: string;
  status: PolicyStatus;
  images: PolicyImage[];
  createdByName: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

/** List shape omits the full body and image metadata. */
export interface PolicyListItem {
  id: string;
  title: string;
  category: PolicyCategory;
  status: PolicyStatus;
  excerpt: string;
  imageCount: number;
  updatedAt: string;
  publishedAt: string | null;
}

export interface CreatePolicyInput {
  title: string;
  category: PolicyCategory;
  /** Plain text; lines starting with `## ` are section headings. */
  body: string;
  status?: PolicyStatus;
}

export type UpdatePolicyInput = Partial<CreatePolicyInput>;

export interface PolicyListQuery {
  search?: string;
  category?: PolicyCategory;
  /** The backend ignores this filter for PM and Worker callers. */
  status?: PolicyStatus;
}

export interface PolicyListResponse {
  data: PolicyListItem[];
}

export interface PolicyResponse {
  data: Policy;
}

export interface PolicyMutationResponse {
  message: string;
  data: Policy;
}

export interface PolicyImageMutationResponse {
  message: string;
  data: PolicyImage;
}

export interface PolicyImageRemovalResponse {
  message: string;
  data: { id: string };
}

/** File and caption fields sent as multipart/form-data by the service. */
export interface AddPolicyImageInput {
  file: File;
  caption?: string;
}

/** Unwrapped operations shared by the real and mock policy services. */
export interface PolicyService {
  listPolicies(query?: PolicyListQuery): Promise<PolicyListItem[]>;
  getPolicy(policyId: string): Promise<Policy>;
  createPolicy(input: CreatePolicyInput): Promise<Policy>;
  updatePolicy(policyId: string, input: UpdatePolicyInput): Promise<Policy>;
  addImage(policyId: string, input: AddPolicyImageInput): Promise<PolicyImage>;
  removeImage(policyId: string, attachmentId: string): Promise<{ id: string }>;
}
