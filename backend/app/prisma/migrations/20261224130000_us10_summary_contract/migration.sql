-- Retain every saved summary, including the original creation time.
BEGIN;
ALTER TABLE "ai_summaries" RENAME COLUMN "generated_at" TO "created_at";
ALTER INDEX "ai_summaries_project_id_generated_at_idx" RENAME TO "ai_summaries_project_id_created_at_idx";
ALTER INDEX "ai_summaries_trigger_generated_at_idx" RENAME TO "ai_summaries_trigger_created_at_idx";

-- JSON null denotes legacy rows with no snapshot. Never invent a historical baseline.
UPDATE "ai_summaries" SET "snapshot" = 'null'::jsonb WHERE "snapshot" IS NULL;
ALTER TABLE "ai_summaries" ALTER COLUMN "snapshot" SET NOT NULL;
ALTER TABLE "ai_summaries" ALTER COLUMN "source" DROP DEFAULT;
ALTER TABLE "ai_summaries" ALTER COLUMN "source" TYPE "AiSource" USING "source"::"AiSource";
COMMIT;
