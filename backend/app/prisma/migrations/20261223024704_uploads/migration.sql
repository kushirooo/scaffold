-- CreateEnum
CREATE TYPE "AttachmentKind" AS ENUM ('RECEIPT', 'POLICY_IMAGE');

-- CreateEnum
CREATE TYPE "ReadStatus" AS ENUM ('PENDING', 'DONE', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "attachments" (
    "id" UUID NOT NULL,
    "kind" "AttachmentKind" NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "data" BYTEA NOT NULL,
    "caption" TEXT,
    "uploaded_by" UUID NOT NULL,
    "uploaded_by_name" TEXT NOT NULL,
    "read_status" "ReadStatus" NOT NULL DEFAULT 'PENDING',
    "extracted_text" TEXT,
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "attachments_sha256_idx" ON "attachments"("sha256");

-- CreateIndex
CREATE INDEX "attachments_read_status_created_at_idx" ON "attachments"("read_status", "created_at");

-- AddCheckConstraint
-- Raw SQL: Prisma cannot express CHECK constraints (Sprint 3 contract 3.2).
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_size_limit" CHECK ("size_bytes" BETWEEN 1 AND 5242880);
