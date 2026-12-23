-- Earlier summaries have no baseline. Keep their saved bullets and evidence.
ALTER TABLE "ai_summaries" ADD COLUMN "snapshot" JSONB;
