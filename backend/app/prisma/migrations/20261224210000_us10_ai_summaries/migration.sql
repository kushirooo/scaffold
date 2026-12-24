-- CreateEnum
CREATE TYPE "SummaryTrigger" AS ENUM ('DAILY', 'EVENT', 'MANUAL');

-- CreateEnum
CREATE TYPE "SummaryFocus" AS ENUM ('GENERAL', 'PROGRESS', 'RISKS', 'DELAYS', 'BUDGET');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'AI_SUMMARY_READY';

-- CreateTable
CREATE TABLE "ai_summaries" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "trigger" "SummaryTrigger" NOT NULL,
    "trigger_reason" TEXT,
    "focus" "SummaryFocus" NOT NULL DEFAULT 'GENERAL',
    "period_start" TIMESTAMPTZ(6) NOT NULL,
    "period_end" TIMESTAMPTZ(6) NOT NULL,
    "bullets" JSONB NOT NULL,
    "facts" JSONB NOT NULL,
    "snapshot" JSONB NOT NULL,
    "source" "AiSource" NOT NULL,
    "model" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requested_by" UUID,
    "requested_by_name" TEXT,

    CONSTRAINT "ai_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_summaries_project_id_created_at_idx" ON "ai_summaries"("project_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_summaries_trigger_created_at_idx" ON "ai_summaries"("trigger", "created_at");

-- AddForeignKey
ALTER TABLE "ai_summaries" ADD CONSTRAINT "ai_summaries_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

