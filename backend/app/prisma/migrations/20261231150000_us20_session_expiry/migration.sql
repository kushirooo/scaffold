ALTER TABLE "sessions"
  ADD COLUMN "last_active_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "remember_me" BOOLEAN NOT NULL DEFAULT false;

-- Existing sessions only recorded activity at creation.
UPDATE "sessions" SET "last_active_at" = "created_at";
