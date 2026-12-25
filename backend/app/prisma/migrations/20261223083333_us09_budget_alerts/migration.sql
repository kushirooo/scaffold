-- CreateEnum
CREATE TYPE "BudgetAlertLevel" AS ENUM ('NONE', 'BELOW_25', 'BELOW_10', 'EXHAUSTED');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'BUDGET_ALERT';

-- CreateTable
CREATE TABLE "budget_alert_states" (
    "project_id" UUID NOT NULL,
    "level" "BudgetAlertLevel" NOT NULL DEFAULT 'NONE',
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "budget_alert_states_pkey" PRIMARY KEY ("project_id")
);

-- AddForeignKey
ALTER TABLE "budget_alert_states" ADD CONSTRAINT "budget_alert_states_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
