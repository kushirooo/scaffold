-- CreateEnum
CREATE TYPE "AiSource" AS ENUM ('AI', 'RULES');

-- CreateEnum
CREATE TYPE "AiFeature" AS ENUM ('SUMMARY', 'DELAY_ANALYSIS', 'ASSISTANT', 'RECEIPT_OCR', 'IMAGE_READ');

-- CreateEnum
CREATE TYPE "AiOutcome" AS ENUM ('OK', 'INVALID_OUTPUT', 'PROVIDER_ERROR', 'TIMEOUT', 'REFUSED');

-- CreateTable
CREATE TABLE "ai_request_logs" (
    "id" UUID NOT NULL,
    "feature" "AiFeature" NOT NULL,
    "model" TEXT NOT NULL,
    "project_id" UUID,
    "prompt_tokens" INTEGER NOT NULL DEFAULT 0,
    "cache_hit_tokens" INTEGER NOT NULL DEFAULT 0,
    "completion_tokens" INTEGER NOT NULL DEFAULT 0,
    "latency_ms" INTEGER NOT NULL,
    "outcome" "AiOutcome" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_request_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_request_logs_created_at_idx" ON "ai_request_logs"("created_at");

-- CreateIndex
CREATE INDEX "ai_request_logs_feature_created_at_idx" ON "ai_request_logs"("feature", "created_at");

-- CreateTable
CREATE TABLE "ai_job_locks" (
    "name" TEXT NOT NULL,
    "owner" UUID NOT NULL,
    "locked_until" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ai_job_locks_pkey" PRIMARY KEY ("name")
);
