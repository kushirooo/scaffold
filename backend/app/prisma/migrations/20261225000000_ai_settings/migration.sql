-- CreateTable
CREATE TABLE "ai_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_by" UUID,
    "updated_by_name" TEXT,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ai_settings_pkey" PRIMARY KEY ("id")
);

-- The switch is one row. Prisma cannot express a CHECK constraint.
ALTER TABLE "ai_settings"
    ADD CONSTRAINT "ai_settings_single_row" CHECK ("id" = 1);
