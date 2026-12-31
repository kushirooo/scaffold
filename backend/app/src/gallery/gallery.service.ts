import { Injectable, type OnModuleInit } from '@nestjs/common';
import { AttachmentAccessRegistry } from '../attachments/attachment-access.registry.js';
import type { UploadedFile } from '../attachments/attachment.types.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import type { ListingStatus, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  INVALID_COVER_IMAGE,
  type CreateGalleryDto,
  type UpdateGalleryDto,
} from './gallery.dto.js';
import {
  galleryListing,
  galleryListingInclude,
  galleryReview,
  galleryReviewInclude,
  publicListingWhere,
  type Listing,
} from './gallery-mappers.js';

const IMAGE_LIMIT = 6;
const FEATURED_LIMIT = 6;

export function galleryNotFound() {
  return apiError(404, 'NOT_FOUND', 'The item was not found.');
}

function submission(user: AuthenticatedUser, now: Date) {
  return {
    submittedBy: user.id,
    submittedByName: user.fullName,
    submittedAt: now,
  };
}

// Two writes in the same millisecond still need distinct moderation versions.
function nextVersion(listing: Listing, now: Date) {
  return new Date(Math.max(now.getTime(), listing.updatedAt.getTime() + 1));
}

function editState(listing: Listing, user: AuthenticatedUser) {
  const now = new Date();
  const updatedAt = nextVersion(listing, now);
  if (listing.status === 'PENDING') return { updatedAt };
  return {
    ...submission(user, now),
    updatedAt,
    status: 'PENDING' as const,
    isFeatured: false,
    decidedBy: null,
    decidedByName: null,
    decidedAt: null,
    rejectionReason: null,
    removedBy: null,
    removedByName: null,
    removedAt: null,
    removalReason: null,
  };
}

@Injectable()
export class GalleryService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attachments: AttachmentsService,
    private readonly attachmentAccess: AttachmentAccessRegistry,
  ) {}

  onModuleInit() {
    this.attachmentAccess.register(
      'GALLERY_IMAGE',
      async (user, attachment) => {
        if (user.role !== 'ADMIN' && user.role !== 'PROJECT_MANAGER')
          return false;
        const row = await this.prisma.attachment.findFirst({
          where: {
            id: attachment.id,
            kind: 'GALLERY_IMAGE',
            galleryListing: {
              is: {
                project: {
                  isArchived: false,
                  ...(user.role === 'PROJECT_MANAGER'
                    ? { ownerId: user.id }
                    : {}),
                },
              },
            },
          },
          select: { id: true },
        });
        return row !== null;
      },
    );
  }

  async get(user: AuthenticatedUser, projectId: string) {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, ownerId: user.id, isArchived: false },
      select: { galleryListing: { include: galleryListingInclude } },
    });
    if (!project) throw galleryNotFound();
    return {
      data: project.galleryListing
        ? galleryListing(project.galleryListing)
        : null,
    };
  }

  async submit(
    user: AuthenticatedUser,
    projectId: string,
    input: CreateGalleryDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockProject(tx, projectId, user.id);
      if (
        await tx.galleryListing.findUnique({
          where: { projectId },
          select: { id: true },
        })
      ) {
        throw apiError(
          409,
          'LISTING_EXISTS',
          'This project already has a gallery listing.',
        );
      }
      const row = await tx.galleryListing.create({
        data: {
          projectId,
          title: input.title,
          summary: input.summary,
          description: input.description,
          category: input.category,
          location: input.location || null,
          ...submission(user, new Date()),
        },
        include: galleryListingInclude,
      });
      return {
        message: 'Listing sent to an admin for approval.',
        data: galleryListing(row),
      };
    });
  }

  async edit(
    user: AuthenticatedUser,
    projectId: string,
    input: UpdateGalleryDto,
  ) {
    return this.changeAsOwner(user, projectId, async (tx, listing) => {
      if (Object.values(input).every((value) => value === undefined)) {
        throw apiError(400, 'VALIDATION_FAILED', 'Change at least one field.');
      }
      if (
        input.coverImageId &&
        !listing.images.some(({ id }) => id === input.coverImageId)
      ) {
        throw apiError(400, 'INVALID_COVER_IMAGE', INVALID_COVER_IMAGE);
      }
      const row = await tx.galleryListing.update({
        where: { id: listing.id },
        data: {
          title: input.title,
          summary: input.summary,
          description: input.description,
          category: input.category,
          location:
            input.location === undefined ? undefined : input.location || null,
          coverImageId: input.coverImageId,
          ...editState(listing, user),
        },
        include: galleryListingInclude,
      });
      return {
        message:
          listing.status === 'PENDING'
            ? 'Listing updated.'
            : 'Listing updated and sent for approval again.',
        data: galleryListing(row),
      };
    });
  }

  async upload(
    user: AuthenticatedUser,
    projectId: string,
    file: UploadedFile | undefined,
    caption?: string,
  ) {
    return this.changeAsOwner(user, projectId, async (tx, listing) => {
      if (listing.images.length >= IMAGE_LIMIT) {
        throw apiError(
          409,
          'TOO_MANY_IMAGES',
          'A listing can have at most 6 images.',
        );
      }
      const image = await this.attachments.store({
        file,
        kind: 'GALLERY_IMAGE',
        uploader: user,
        caption: caption || null,
        tx,
      });
      await tx.attachment.update({
        where: { id: image.id },
        data: { galleryListingId: listing.id },
        select: { id: true },
      });
      // Gallery images stay out of the AI file processing pipeline.
      const row = await tx.galleryListing.update({
        where: { id: listing.id },
        data: editState(listing, user),
        include: galleryListingInclude,
      });
      return {
        message:
          listing.status === 'PENDING'
            ? 'Image added.'
            : 'Image added and listing sent for approval again.',
        data: galleryListing(row),
      };
    });
  }

  async deleteImage(
    user: AuthenticatedUser,
    projectId: string,
    imageId: string,
  ) {
    return this.changeAsOwner(user, projectId, async (tx, listing) => {
      if (!listing.images.some(({ id }) => id === imageId))
        throw galleryNotFound();
      // The cover foreign key clears itself when the attachment is deleted.
      await this.attachments.delete(imageId, tx);
      const row = await tx.galleryListing.update({
        where: { id: listing.id },
        data: editState(listing, user),
        include: galleryListingInclude,
      });
      return {
        message:
          listing.status === 'PENDING'
            ? 'Image removed.'
            : 'Image removed and listing sent for approval again.',
        data: galleryListing(row),
      };
    });
  }

  async queue(status: ListingStatus = 'PENDING') {
    const rows = await this.prisma.galleryListing.findMany({
      where: { status, project: { isArchived: false } },
      orderBy: [
        status === 'PENDING' ? { submittedAt: 'asc' } : { updatedAt: 'desc' },
        { id: 'asc' },
      ],
      take: 200,
      include: galleryReviewInclude,
    });
    return { data: rows.map(galleryReview) };
  }

  async decide(
    user: AuthenticatedUser,
    id: string,
    expectedUpdatedAt: string,
    reason?: string,
  ) {
    return this.changeById(user, id, async (tx, listing) => {
      if (listing.status !== 'PENDING') {
        throw apiError(
          409,
          'LISTING_NOT_PENDING',
          'This listing has already been approved or rejected.',
        );
      }
      const now = new Date();
      const approved = reason === undefined;
      const result = await tx.galleryListing.updateMany({
        where: {
          id,
          status: 'PENDING',
          updatedAt: new Date(expectedUpdatedAt),
        },
        data: {
          status: approved ? 'APPROVED' : 'REJECTED',
          decidedBy: user.id,
          decidedByName: user.fullName,
          decidedAt: now,
          rejectionReason: reason ?? null,
          publishedAt: approved ? now : undefined,
          updatedAt: nextVersion(listing, now),
        },
      });
      if (result.count === 0) {
        throw apiError(
          409,
          'LISTING_CHANGED',
          'This listing changed after you opened it. Reload it and check it again.',
        );
      }
      const row = await tx.galleryListing.findUniqueOrThrow({
        where: { id },
        include: galleryListingInclude,
      });
      return {
        message: approved ? 'Listing published.' : 'Listing rejected.',
        data: galleryListing(row),
      };
    });
  }

  async feature(user: AuthenticatedUser, id: string, featured: boolean) {
    return this.changeById(
      user,
      id,
      async (tx, listing) => {
        if (listing.status !== 'APPROVED') {
          throw apiError(
            409,
            'LISTING_NOT_APPROVED',
            'Only a published listing can be featured.',
          );
        }
        const message = featured
          ? 'Listing featured.'
          : 'Listing no longer featured.';
        if (listing.isFeatured === featured)
          return { message, data: galleryListing(listing) };
        if (
          featured &&
          (await tx.galleryListing.count({
            where: { ...publicListingWhere, isFeatured: true },
          })) >= FEATURED_LIMIT
        ) {
          throw apiError(
            409,
            'TOO_MANY_FEATURED',
            'You can feature at most 6 projects. Remove one first.',
          );
        }
        const row = await tx.galleryListing.update({
          where: { id },
          data: {
            isFeatured: featured,
            updatedAt: nextVersion(listing, new Date()),
          },
          include: galleryListingInclude,
        });
        return { message, data: galleryListing(row) };
      },
      featured,
    );
  }

  async remove(user: AuthenticatedUser, id: string, reason?: string) {
    return this.changeById(user, id, async (tx, listing) => {
      const message = 'Listing removed from the gallery.';
      if (listing.status === 'REMOVED')
        return { message, data: galleryListing(listing) };
      const now = new Date();
      const row = await tx.galleryListing.update({
        where: { id },
        data: {
          status: 'REMOVED',
          isFeatured: false,
          removedBy: user.id,
          removedByName: user.fullName,
          removedAt: now,
          removalReason: reason || null,
          updatedAt: nextVersion(listing, now),
        },
        include: galleryListingInclude,
      });
      return { message, data: galleryListing(row) };
    });
  }

  private changeAsOwner<T>(
    user: AuthenticatedUser,
    projectId: string,
    change: (tx: Prisma.TransactionClient, listing: Listing) => Promise<T>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockProject(tx, projectId, user.id);
      const listing = await tx.galleryListing.findUnique({
        where: { projectId },
        include: galleryListingInclude,
      });
      if (!listing) throw galleryNotFound();
      return change(tx, listing);
    });
  }

  private changeById<T>(
    user: AuthenticatedUser,
    id: string,
    change: (tx: Prisma.TransactionClient, listing: Listing) => Promise<T>,
    lockFeatured = false,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.galleryListing.findUnique({
        where: { id },
        select: { projectId: true },
      });
      if (!row) throw galleryNotFound();
      if (lockFeatured) {
        // Quota covers all projects. Serialize claims before locking a project.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(14, 6)`;
      }
      await this.lockProject(
        tx,
        row.projectId,
        user.role === 'PROJECT_MANAGER' ? user.id : undefined,
      );
      const listing = await tx.galleryListing.findUnique({
        where: { id },
        include: galleryListingInclude,
      });
      if (!listing) throw galleryNotFound();
      return change(tx, listing);
    });
  }

  private async lockProject(
    tx: Prisma.TransactionClient,
    id: string,
    ownerId?: string,
  ) {
    // Serialize mutations on the same listing and wait for any concurrent archive.
    const [project] = await tx.$queryRaw<{ ownerId: string }[]>`
      SELECT owner_id AS "ownerId" FROM projects
      WHERE id = ${id}::uuid AND NOT is_archived
      FOR UPDATE
    `;
    if (!project || (ownerId !== undefined && project.ownerId !== ownerId))
      throw galleryNotFound();
  }
}
