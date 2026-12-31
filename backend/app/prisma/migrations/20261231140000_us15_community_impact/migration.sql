-- CreateEnum
CREATE TYPE "ImpactStatus" AS ENUM ('PENDING', 'VERIFIED');

-- CreateEnum
CREATE TYPE "ImpactAction" AS ENUM ('CREATED', 'UPDATED', 'VERIFIED', 'UNVERIFIED', 'DELETED', 'FILE_ADDED', 'FILE_REMOVED');

-- AlterEnum
ALTER TYPE "AttachmentKind" ADD VALUE 'IMPACT_REPORT';

-- AlterTable
ALTER TABLE "attachments" ADD COLUMN     "impact_entry_id" UUID;

-- CreateTable
CREATE TABLE "impact_entries" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "occurred_on" DATE NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "beneficiaries" INTEGER,
    "hours_worked" INTEGER,
    "funds_raised" DECIMAL(14,2),
    "status" "ImpactStatus" NOT NULL DEFAULT 'PENDING',
    "verified_by" UUID,
    "verified_by_name" TEXT,
    "verified_at" TIMESTAMPTZ(6),
    "created_by" UUID NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "updated_by" UUID NOT NULL,
    "updated_by_name" TEXT NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "impact_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "impact_change_logs" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,
    "action" "ImpactAction" NOT NULL,
    "changes" JSONB NOT NULL,
    "actor_id" UUID NOT NULL,
    "actor_name" TEXT NOT NULL,
    "actor_role" "UserRole" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "impact_change_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "impact_entries_project_id_deleted_at_occurred_on_idx" ON "impact_entries"("project_id", "deleted_at", "occurred_on");

-- CreateIndex
CREATE INDEX "impact_entries_status_updated_at_idx" ON "impact_entries"("status", "updated_at");

-- CreateIndex
CREATE INDEX "impact_change_logs_entry_id_created_at_idx" ON "impact_change_logs"("entry_id", "created_at");

-- CreateIndex
CREATE INDEX "impact_change_logs_project_id_created_at_idx" ON "impact_change_logs"("project_id", "created_at");

-- CreateIndex
CREATE INDEX "attachments_impact_entry_id_idx" ON "attachments"("impact_entry_id");

-- AddForeignKey
ALTER TABLE "impact_entries" ADD CONSTRAINT "impact_entries_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "impact_change_logs" ADD CONSTRAINT "impact_change_logs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "impact_change_logs" ADD CONSTRAINT "impact_change_logs_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "impact_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_impact_entry_id_fkey" FOREIGN KEY ("impact_entry_id") REFERENCES "impact_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Keep the impact audit trail append-only.
CREATE FUNCTION impact_change_logs_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'IMPACT_LOG_APPEND_ONLY' USING ERRCODE = 'P0001';
END;
$$;

CREATE TRIGGER impact_change_logs_append_only
  BEFORE UPDATE OR DELETE ON impact_change_logs
  FOR EACH ROW EXECUTE FUNCTION impact_change_logs_append_only();

ALTER TABLE impact_entries
  ADD CONSTRAINT impact_entries_numbers_non_negative CHECK (
    (beneficiaries IS NULL OR beneficiaries >= 0)
    AND (hours_worked IS NULL OR hours_worked >= 0)
    AND (funds_raised IS NULL OR funds_raised >= 0)
  );
