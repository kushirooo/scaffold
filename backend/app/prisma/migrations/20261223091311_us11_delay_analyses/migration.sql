-- CreateEnum
CREATE TYPE "AnalysisTrigger" AS ENUM ('AUTO', 'MANUAL');

-- CreateEnum
CREATE TYPE "DelaySeverity" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'NONE');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'DELAY_ANALYSIS_READY';

-- CreateTable
CREATE TABLE "delay_analyses" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "trigger" "AnalysisTrigger" NOT NULL,
    "severity" "DelaySeverity" NOT NULL,
    "severity_reasons" JSONB NOT NULL,
    "primary_cause" JSONB,
    "factors" JSONB NOT NULL,
    "suggestions" JSONB NOT NULL,
    "explanation" TEXT NOT NULL,
    "indicators" JSONB NOT NULL,
    "facts" JSONB NOT NULL,
    "fingerprint" CHAR(64) NOT NULL,
    "source" "AiSource" NOT NULL,
    "model" TEXT,
    "requested_by" UUID,
    "requested_by_name" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delay_analyses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "delay_analyses_project_id_created_at_idx" ON "delay_analyses"("project_id", "created_at");

-- AddForeignKey
ALTER TABLE "delay_analyses" ADD CONSTRAINT "delay_analyses_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
