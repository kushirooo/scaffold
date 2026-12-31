export type ListingStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REMOVED';

export type GalleryCategory =
  | 'RESIDENTIAL'
  | 'EDUCATION'
  | 'HEALTHCARE'
  | 'INFRASTRUCTURE'
  | 'COMMERCIAL'
  | 'INDUSTRIAL'
  | 'OTHER';

export type PublicProjectStatus = 'ACTIVE' | 'COMPLETED';

export type GalleryFilter = 'all' | 'active' | 'completed' | 'featured';

export type ProjectLifecycleStatus = 'ACTIVE' | 'ON_HOLD' | 'COMPLETED';

export interface GalleryImage {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  caption: string | null;
  createdAt: string;
}

export interface GalleryListing {
  id: string;
  projectId: string;
  projectName: string;
  projectStatus: ProjectLifecycleStatus;
  ownerName?: string;
  title: string;
  summary: string;
  description: string;
  category: GalleryCategory;
  location: string | null;
  status: ListingStatus;
  isFeatured: boolean;
  coverImageId: string | null;
  images: GalleryImage[];
  submittedByName: string;
  submittedAt: string;
  decidedByName: string | null;
  decidedAt: string | null;
  rejectionReason: string | null;
  removedByName: string | null;
  removedAt: string | null;
  removalReason: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicProjectImage {
  id: string;
  caption: string | null;
}

export interface PublicProjectCard {
  id: string;
  title: string;
  summary: string;
  category: GalleryCategory;
  location: string | null;
  status: PublicProjectStatus;
  startDate: string;
  endDate: string;
  isFeatured: boolean;
  coverImage: PublicProjectImage | null;
}

export interface PublicProjectDetail extends PublicProjectCard {
  description: string;
  images: PublicProjectImage[];
  publishedAt: string;
}

export interface CreateGalleryListingInput {
  title: string;
  summary: string;
  description: string;
  category: GalleryCategory;
  location?: string | null;
}

export interface UpdateGalleryListingInput {
  title?: string;
  summary?: string;
  description?: string;
  category?: GalleryCategory;
  location?: string | null;
  coverImageId?: string | null;
}