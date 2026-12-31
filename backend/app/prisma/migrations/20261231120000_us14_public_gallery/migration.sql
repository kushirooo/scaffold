-- CreateEnum
CREATE TYPE "ListingStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REMOVED');

-- CreateEnum
CREATE TYPE "GalleryCategory" AS ENUM ('RESIDENTIAL', 'EDUCATION', 'HEALTHCARE', 'INFRASTRUCTURE', 'COMMERCIAL', 'INDUSTRIAL', 'OTHER');

-- AlterEnum
ALTER TYPE "AttachmentKind" ADD VALUE 'GALLERY_IMAGE';

-- AlterTable
ALTER TABLE "attachments" ADD COLUMN     "gallery_listing_id" UUID;

-- CreateTable
CREATE TABLE "gallery_listings" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" "GalleryCategory" NOT NULL,
    "location" TEXT,
    "status" "ListingStatus" NOT NULL DEFAULT 'PENDING',
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "cover_image_id" UUID,
    "submitted_by" UUID NOT NULL,
    "submitted_by_name" TEXT NOT NULL,
    "submitted_at" TIMESTAMPTZ(6) NOT NULL,
    "decided_by" UUID,
    "decided_by_name" TEXT,
    "decided_at" TIMESTAMPTZ(6),
    "rejection_reason" TEXT,
    "removed_by" UUID,
    "removed_by_name" TEXT,
    "removed_at" TIMESTAMPTZ(6),
    "removal_reason" TEXT,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "gallery_listings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "gallery_listings_project_id_key" ON "gallery_listings"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "gallery_listings_cover_image_id_key" ON "gallery_listings"("cover_image_id");

-- CreateIndex
CREATE INDEX "gallery_listings_status_updated_at_idx" ON "gallery_listings"("status", "updated_at");

-- CreateIndex
CREATE INDEX "gallery_listings_status_is_featured_idx" ON "gallery_listings"("status", "is_featured");

-- CreateIndex
CREATE INDEX "attachments_gallery_listing_id_idx" ON "attachments"("gallery_listing_id");

-- AddForeignKey
ALTER TABLE "gallery_listings" ADD CONSTRAINT "gallery_listings_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gallery_listings" ADD CONSTRAINT "gallery_listings_cover_image_id_fkey" FOREIGN KEY ("cover_image_id") REFERENCES "attachments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_gallery_listing_id_fkey" FOREIGN KEY ("gallery_listing_id") REFERENCES "gallery_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

