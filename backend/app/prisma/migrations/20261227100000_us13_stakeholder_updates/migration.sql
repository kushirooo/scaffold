-- CreateEnum
CREATE TYPE "MilestoneShareStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PublicMilestoneStatus" AS ENUM ('ON_TRACK', 'AT_RISK', 'OVERDUE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ProgressUpdateKind" AS ENUM ('SHARED', 'STATUS_CHANGED', 'PROGRESS', 'DETAILS_CHANGED');

-- CreateTable
CREATE TABLE "milestone_shares" (
    "milestone_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "status" "MilestoneShareStatus" NOT NULL DEFAULT 'PENDING',
    "next_action" TEXT,
    "responsible_id" UUID,
    "requested_by" UUID NOT NULL,
    "requested_by_name" TEXT NOT NULL,
    "requested_at" TIMESTAMPTZ(6) NOT NULL,
    "decided_by" UUID,
    "decided_by_name" TEXT,
    "decided_at" TIMESTAMPTZ(6),
    "rejection_reason" TEXT,
    "last_status" "PublicMilestoneStatus",
    "last_band" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "milestone_shares_pkey" PRIMARY KEY ("milestone_id")
);

-- CreateTable
CREATE TABLE "progress_updates" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "milestone_id" UUID NOT NULL,
    "kind" "ProgressUpdateKind" NOT NULL,
    "milestone_name" TEXT NOT NULL,
    "status" "PublicMilestoneStatus" NOT NULL,
    "completion_percent" INTEGER NOT NULL,
    "target_date" DATE NOT NULL,
    "next_action" TEXT NOT NULL,
    "responsible_name" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "pinned_at" TIMESTAMPTZ(6),
    "pinned_by" UUID,
    "pinned_by_name" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "progress_updates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "milestone_shares_status_updated_at_idx" ON "milestone_shares"("status", "updated_at");

-- CreateIndex
CREATE INDEX "milestone_shares_project_id_idx" ON "milestone_shares"("project_id");

-- CreateIndex
CREATE INDEX "progress_updates_project_id_created_at_idx" ON "progress_updates"("project_id", "created_at");

-- CreateIndex
CREATE INDEX "progress_updates_milestone_id_idx" ON "progress_updates"("milestone_id");

-- CreateIndex
CREATE INDEX "progress_updates_pinned_at_idx" ON "progress_updates"("pinned_at");

-- AddForeignKey
ALTER TABLE "milestone_shares" ADD CONSTRAINT "milestone_shares_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestone_shares" ADD CONSTRAINT "milestone_shares_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "progress_updates" ADD CONSTRAINT "progress_updates_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "progress_updates" ADD CONSTRAINT "progress_updates_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

