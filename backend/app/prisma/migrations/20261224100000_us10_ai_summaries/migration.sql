-- US10 project summaries and in-app notifications.
ALTER TYPE "NotificationType" ADD VALUE 'AI_SUMMARY_READY';

CREATE TYPE "SummaryTrigger" AS ENUM ('DAILY', 'EVENT', 'MANUAL');
CREATE TYPE "SummaryFocus" AS ENUM ('GENERAL', 'PROGRESS', 'RISKS', 'DELAYS', 'BUDGET');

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
    "source" TEXT NOT NULL DEFAULT 'RULES',
    "model" TEXT,
    "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requested_by" UUID,
    "requested_by_name" TEXT,

    CONSTRAINT "ai_summaries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ai_summaries_project_id_generated_at_idx"
    ON "ai_summaries"("project_id", "generated_at");
CREATE INDEX "ai_summaries_trigger_generated_at_idx"
    ON "ai_summaries"("trigger", "generated_at");

ALTER TABLE "ai_summaries"
    ADD CONSTRAINT "ai_summaries_project_id_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
