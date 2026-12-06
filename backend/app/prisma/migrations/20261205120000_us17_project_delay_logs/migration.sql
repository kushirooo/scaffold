-- US17 categorized delay logging and project history.
CREATE TYPE "DelayTargetType" AS ENUM ('TASK', 'MILESTONE');

CREATE TYPE "DelayCategory" AS ENUM (
    'RESOURCE_SHORTAGE',
    'SCOPE_CHANGE',
    'EXTERNAL_FACTOR',
    'TECHNICAL_ISSUE',
    'COMMUNICATION_DELAY',
    'OTHER'
);

CREATE TABLE "project_delay_logs" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "target_type" "DelayTargetType" NOT NULL,
    "target_id" UUID NOT NULL,
    "category" "DelayCategory" NOT NULL,
    "explanation" TEXT,
    "target_date_at_log" DATE NOT NULL,
    "logged_by" UUID NOT NULL,
    "logged_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_delay_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "project_delay_logs_project_id_created_at_idx"
    ON "project_delay_logs"("project_id", "created_at");
CREATE INDEX "project_delay_logs_project_id_category_created_at_idx"
    ON "project_delay_logs"("project_id", "category", "created_at");
CREATE INDEX "project_delay_logs_project_id_target_type_target_id_created_at_idx"
    ON "project_delay_logs"("project_id", "target_type", "target_id", "created_at");

ALTER TABLE "project_delay_logs"
    ADD CONSTRAINT "project_delay_logs_project_id_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
