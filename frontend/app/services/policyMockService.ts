/** Contract-shaped US12 policy fixtures. Admin samples include drafts; public fixtures are published only. */

import type {
  Policy,
  PolicyListItem,
  PolicyListResponse,
  CreatePolicyInput,
  UpdatePolicyInput,
  PolicyImage,
  AddPolicyImageInput,
  PolicyListQuery,
  PolicyService,
} from '../types/policy';
import type { SystemRole } from '../types/auth';

const SITE_SAFETY_POLICY: Policy = {
  id: '9f3e2c1d-5b7a-4d8e-9c1f-6a3b2d4e5f70',
  title: 'Site Safety Policy',
  category: 'SAFETY',
  body: '## Scope\nThis sample policy applies to every demonstration project site visit and inspection.\n\n## Protective equipment\nHard hats and safety boots must be worn during site work. Report damaged equipment to the project manager before entering the work area.',
  status: 'PUBLISHED',
  images: [
    {
      id: '567f8091-a2b3-44c5-e67f-8091a2b3c4d5',
      fileName: 'sample-site-safety-sign.webp',
      mimeType: 'image/webp',
      sizeBytes: 248320,
      caption: 'Example safety sign',
      readStatus: 'DONE',
      createdAt: '2026-12-11T02:00:00.000Z',
    },
    {
      id: '678091a2-b3c4-45d6-f780-91a2b3c4d5e6',
      fileName: 'sample-protective-equipment.png',
      mimeType: 'image/png',
      sizeBytes: 382104,
      caption: 'Example protective equipment',
      readStatus: 'SKIPPED',
      createdAt: '2026-12-11T02:05:00.000Z',
    },
  ],
  createdByName: 'Nurul Aisyah',
  updatedByName: 'Nurul Aisyah',
  createdAt: '2026-12-10T06:00:00.000Z',
  updatedAt: '2026-12-11T02:00:00.000Z',
  publishedAt: '2026-12-11T02:00:00.000Z',
};

const PROJECT_DELIVERY_GUIDE: Policy = {
  id: 'a04f3d2e-6c8b-4e9f-ad2a-7b4c3d5e6f81',
  title: 'Project Delivery Guide',
  category: 'PROJECT_DELIVERY',
  body: '## Weekly coordination\nProject teams should review upcoming work, site access and open decisions during the weekly coordination meeting.\n\n## Change records\nRecord material changes to milestones and project dates in the project system.',
  status: 'PUBLISHED',
  images: [],
  createdByName: 'Nurul Aisyah',
  updatedByName: 'Nurul Aisyah',
  createdAt: '2026-12-08T05:00:00.000Z',
  updatedAt: '2026-12-14T01:30:00.000Z',
  publishedAt: '2026-12-09T03:00:00.000Z',
};

const STAFF_ONBOARDING_DRAFT: Policy = {
  id: 'b15a4e3f-7d9c-4f0a-be3b-8c5d4e6f7082',
  title: 'Staff Site Onboarding Checklist',
  category: 'HR',
  body: '## Before the first visit\nConfirm site induction details and the correct project contact before a new staff member visits a sample project site.',
  status: 'DRAFT',
  images: [
    {
      id: '7891a2b3-c4d5-46e7-8091-a2b3c4d5e6f7',
      fileName: 'sample-induction-flow.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 516000,
      caption: 'Draft induction flow',
      readStatus: 'PENDING',
      createdAt: '2026-12-16T09:00:00.000Z',
    },
  ],
  createdByName: 'Nurul Aisyah',
  updatedByName: 'Nurul Aisyah',
  createdAt: '2026-12-15T04:00:00.000Z',
  updatedAt: '2026-12-16T09:00:00.000Z',
  publishedAt: null,
};

export const MOCK_ADMIN_POLICIES: Policy[] = [
  SITE_SAFETY_POLICY,
  STAFF_ONBOARDING_DRAFT,
  PROJECT_DELIVERY_GUIDE,
];

export const MOCK_PUBLISHED_POLICIES: Policy[] = [
  SITE_SAFETY_POLICY,
  PROJECT_DELIVERY_GUIDE,
];

function toPolicyListItem(policy: Policy): PolicyListItem {
  const excerpt = policy.body.replace(/^## /gm, '').slice(0, 200);
  const wordBoundary = excerpt.lastIndexOf(' ');

  return {
    id: policy.id,
    title: policy.title,
    category: policy.category,
    status: policy.status,
    excerpt:
      policy.body.length > 200 && wordBoundary > 0
        ? `${excerpt.slice(0, wordBoundary)}…`
        : policy.body.length > 200
          ? `${excerpt}…`
          : excerpt,
    imageCount: policy.images.length,
    updatedAt: policy.updatedAt,
    publishedAt: policy.publishedAt,
  };
}

export const MOCK_ADMIN_POLICY_LIST_RESPONSE: PolicyListResponse = {
  data: MOCK_ADMIN_POLICIES.map(toPolicyListItem),
};

export const MOCK_PUBLISHED_POLICY_LIST_RESPONSE: PolicyListResponse = {
  data: MOCK_PUBLISHED_POLICIES.map(toPolicyListItem),
};

const waitForMock = () => new Promise<void>((resolve) => setTimeout(resolve, 160));
let mockPolicies: Policy[] = structuredClone(MOCK_ADMIN_POLICIES);
const uploadedMockFiles = new Map<string, Blob>();

export class PolicyMockError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'PolicyMockError';
    this.code = code;
    this.status = status;
  }
}

function requireAdmin(role: SystemRole): void {
  if (role !== 'ADMIN') throw new PolicyMockError('Only an Admin can manage policies.', 'FORBIDDEN', 403);
}

function validatePolicyFields(input: Partial<CreatePolicyInput>): void {
  if ('title' in input && (typeof input.title !== 'string' || input.title.trim().length < 1 || input.title.length > 200)) {
    throw new PolicyMockError('Title must be between 1 and 200 characters.', 'VALIDATION_FAILED', 400);
  }
  if ('body' in input && (typeof input.body !== 'string' || input.body.trim().length < 1 || input.body.length > 20000)) {
    throw new PolicyMockError('Policy body must be between 1 and 20,000 characters.', 'VALIDATION_FAILED', 400);
  }
  if ('category' in input && !['SAFETY', 'QUALITY', 'HR', 'FINANCE', 'PROJECT_DELIVERY', 'GENERAL'].includes(input.category ?? '')) {
    throw new PolicyMockError('Select a valid policy category.', 'INVALID_POLICY_CATEGORY', 400);
  }
  if ('status' in input && input.status !== 'DRAFT' && input.status !== 'PUBLISHED') {
    throw new PolicyMockError('Select Draft or Published status.', 'INVALID_STATUS', 400);
  }
}

/** List only role-visible mock policies, matching the US12 read permissions. */
export async function listMockPolicies(
  role: SystemRole,
  query: PolicyListQuery = {},
): Promise<PolicyListItem[]> {
  if (role === 'VIEWER') throw new Error('Policy Library is not available to Viewers.');
  const search = query.search?.trim() ?? '';
  if (search && (search.length < 2 || search.length > 100)) {
    throw new Error('Policy search must be between 2 and 100 characters.');
  }
  await waitForMock();
  const visible = role === 'ADMIN'
    ? mockPolicies.filter((policy) => !query.status || policy.status === query.status)
    : mockPolicies.filter((policy) => policy.status === 'PUBLISHED');
  const normalizedSearch = search.toLocaleLowerCase();
  return visible
    .filter((policy) => !query.category || policy.category === query.category)
    .filter((policy) => !normalizedSearch || `${policy.title}\n${policy.body}`.toLocaleLowerCase().includes(normalizedSearch))
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .map(toPolicyListItem);
}

/** Draft policy IDs are intentionally unreachable to PM and Worker mock callers. */
export async function getMockPolicy(policyId: string, role: SystemRole): Promise<Policy> {
  if (role === 'VIEWER') throw new Error('Policy Library is not available to Viewers.');
  await waitForMock();
  const visible = role === 'ADMIN'
    ? mockPolicies
    : mockPolicies.filter((item) => item.status === 'PUBLISHED');
  const policy = visible.find((item) => item.id === policyId);
  if (!policy) throw new Error('Policy not found.');
  return structuredClone(policy);
}

export async function createMockPolicy(input: CreatePolicyInput, role: SystemRole): Promise<Policy> {
  requireAdmin(role);
  validatePolicyFields({ ...input, title: input.title, body: input.body, category: input.category });
  await waitForMock();
  const now = new Date().toISOString();
  const status = input.status ?? 'DRAFT';
  const policy: Policy = {
    id: crypto.randomUUID(),
    title: input.title.trim(),
    category: input.category,
    body: input.body,
    status,
    images: [],
    createdByName: 'Demo Admin',
    updatedByName: 'Demo Admin',
    createdAt: now,
    updatedAt: now,
    publishedAt: status === 'PUBLISHED' ? now : null,
  };
  mockPolicies = [policy, ...mockPolicies];
  return structuredClone(policy);
}

export async function updateMockPolicy(
  policyId: string,
  input: UpdatePolicyInput,
  role: SystemRole,
): Promise<Policy> {
  requireAdmin(role);
  if (Object.keys(input).length === 0) throw new PolicyMockError('Change at least one policy field.', 'VALIDATION_FAILED', 400);
  validatePolicyFields(input);
  await waitForMock();
  const index = mockPolicies.findIndex((policy) => policy.id === policyId);
  if (index < 0) throw new PolicyMockError('Policy not found.', 'NOT_FOUND', 404);
  const current = mockPolicies[index];
  const status = input.status ?? current.status;
  const updated: Policy = {
    ...current,
    ...input,
    title: input.title?.trim() ?? current.title,
    status,
    updatedAt: new Date().toISOString(),
    updatedByName: 'Demo Admin',
    publishedAt: status === 'PUBLISHED' ? current.publishedAt ?? new Date().toISOString() : current.publishedAt,
  };
  mockPolicies = mockPolicies.map((policy, itemIndex) => itemIndex === index ? updated : policy);
  return structuredClone(updated);
}

export async function addMockPolicyImage(
  policyId: string,
  input: AddPolicyImageInput,
  role: SystemRole,
): Promise<PolicyImage> {
  requireAdmin(role);
  if (!input?.file) throw new PolicyMockError('Choose an image file to upload.', 'FILE_REQUIRED', 400);
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(input.file.type)) {
    throw new PolicyMockError('Upload a JPEG, PNG or WebP image.', 'INVALID_FILE_TYPE', 400);
  }
  if (input.file.size > 5 * 1024 * 1024) throw new PolicyMockError('Image files must be 5 MB or smaller.', 'FILE_TOO_LARGE', 413);
  if ((input.caption ?? '').length > 200) throw new PolicyMockError('Image captions must be 200 characters or fewer.', 'VALIDATION_FAILED', 400);
  await waitForMock();
  const policy = mockPolicies.find((item) => item.id === policyId);
  if (!policy) throw new PolicyMockError('Policy not found.', 'NOT_FOUND', 404);
  if (policy.images.length >= 10) throw new PolicyMockError('A policy can have at most 10 images.', 'TOO_MANY_IMAGES', 409);
  const image: PolicyImage = {
    id: crypto.randomUUID(),
    fileName: input.file.name || 'policy-image',
    mimeType: input.file.type,
    sizeBytes: input.file.size,
    caption: input.caption?.trim() || null,
    readStatus: 'SKIPPED',
    createdAt: new Date().toISOString(),
  };
  uploadedMockFiles.set(image.id, input.file);
  mockPolicies = mockPolicies.map((item) => item.id === policyId
    ? { ...item, images: [...item.images, image], updatedAt: image.createdAt, updatedByName: 'Demo Admin' }
    : item);
  return structuredClone(image);
}

export async function removeMockPolicyImage(
  policyId: string,
  attachmentId: string,
  role: SystemRole,
): Promise<{ id: string }> {
  requireAdmin(role);
  await waitForMock();
  const policy = mockPolicies.find((item) => item.id === policyId);
  if (!policy || !policy.images.some((image) => image.id === attachmentId)) {
    throw new PolicyMockError('Policy image not found.', 'NOT_FOUND', 404);
  }
  mockPolicies = mockPolicies.map((item) => item.id === policyId
    ? { ...item, images: item.images.filter((image) => image.id !== attachmentId), updatedAt: new Date().toISOString(), updatedByName: 'Demo Admin' }
    : item);
  uploadedMockFiles.delete(attachmentId);
  return { id: attachmentId };
}

/** Return a clearly-labelled sample image through the authenticated policy view. */
export async function getMockPolicyImageBlob(
  policyId: string,
  imageId: string,
  role: SystemRole,
): Promise<Blob> {
  const policy = await getMockPolicy(policyId, role);
  const image = policy.images.find((item) => item.id === imageId);
  if (!image) throw new Error('Policy image not found.');
  const uploaded = uploadedMockFiles.get(imageId);
  if (uploaded) return uploaded;
  const label = (image.caption ?? image.fileName).replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="560" viewBox="0 0 960 560"><rect width="960" height="560" fill="#f5f7ff"/><rect x="28" y="28" width="904" height="504" rx="24" fill="#fff" stroke="#cbd5e1" stroke-width="4"/><circle cx="480" cy="205" r="112" fill="#08086f"/><path d="M480 124 558 265H402z" fill="#fbbf24"/><path d="M480 167v48m0 25v2" stroke="#08086f" stroke-width="14" stroke-linecap="round"/><text x="480" y="390" text-anchor="middle" font-family="Arial,sans-serif" font-size="32" font-weight="700" fill="#08086f">SAMPLE POLICY IMAGE</text><text x="480" y="438" text-anchor="middle" font-family="Arial,sans-serif" font-size="24" fill="#334155">${label}</text></svg>`;
  return new Blob([svg], { type: 'image/svg+xml' });
}

/** A role-bound mock implementation matching the shared read/write service contract. */
export function getMockPolicyService(role: SystemRole): PolicyService {
  return {
    listPolicies: (query) => listMockPolicies(role, query),
    getPolicy: (policyId) => getMockPolicy(policyId, role),
    createPolicy: (input) => createMockPolicy(input, role),
    updatePolicy: (policyId, input) => updateMockPolicy(policyId, input, role),
    addImage: (policyId, input) => addMockPolicyImage(policyId, input, role),
    removeImage: (policyId, attachmentId) => removeMockPolicyImage(policyId, attachmentId, role),
  };
}
