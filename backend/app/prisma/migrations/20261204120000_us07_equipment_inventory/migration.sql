-- US07 equipment inventory, assignments, type catalog and status history.
CREATE TYPE "EquipmentStatus" AS ENUM ('AVAILABLE', 'IN_USE', 'MAINTENANCE', 'DECOMMISSIONED');

CREATE TABLE "equipment_types" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "equipment_types_pkey" PRIMARY KEY ("id")
);

-- Enforce uniqueness independent of letter casing (e.g. drill and Drill).
CREATE UNIQUE INDEX "equipment_types_name_lower_key" ON "equipment_types" (LOWER("name"));

CREATE TABLE "equipment" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "location" TEXT NOT NULL,
    "status" "EquipmentStatus" NOT NULL DEFAULT 'AVAILABLE',
    "maintenance_notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "equipment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "equipment_quantity_positive" CHECK ("quantity" > 0),
    CONSTRAINT "equipment_unit_cost_nonnegative" CHECK ("unit_cost" >= 0)
);

CREATE TABLE "equipment_assignments" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "checked_out_by" UUID NOT NULL,
    "checked_out_by_name" TEXT NOT NULL,
    "checkout_date" DATE NOT NULL,
    "expected_return_date" DATE,
    "returned_at" TIMESTAMPTZ(6),
    "returned_by" UUID,
    "returned_by_name" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "equipment_assignments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "equipment_assignments_return_date_check" CHECK (
      "expected_return_date" IS NULL OR "expected_return_date" >= "checkout_date"
    )
);

-- One inventory record represents a single assignable lot, so only one project
-- can hold an equipment record at a time. Returned rows remain as history.
CREATE UNIQUE INDEX "equipment_assignments_one_open_per_equipment_key"
    ON "equipment_assignments" ("equipment_id") WHERE "returned_at" IS NULL;

CREATE TABLE "equipment_status_history" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "from_status" "EquipmentStatus",
    "to_status" "EquipmentStatus" NOT NULL,
    "notes" TEXT,
    "changed_by" UUID NOT NULL,
    "changed_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "equipment_status_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "equipment_status_name_idx" ON "equipment" ("status", "name");
CREATE INDEX "equipment_type_id_idx" ON "equipment" ("type_id");
CREATE INDEX "equipment_assignments_equipment_id_checkout_date_idx" ON "equipment_assignments" ("equipment_id", "checkout_date");
CREATE INDEX "equipment_assignments_project_id_checkout_date_idx" ON "equipment_assignments" ("project_id", "checkout_date");
CREATE INDEX "equipment_assignments_checked_out_by_idx" ON "equipment_assignments" ("checked_out_by");
CREATE INDEX "equipment_status_history_equipment_id_created_at_idx" ON "equipment_status_history" ("equipment_id", "created_at");

ALTER TABLE "equipment" ADD CONSTRAINT "equipment_type_id_fkey"
    FOREIGN KEY ("type_id") REFERENCES "equipment_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "equipment_assignments" ADD CONSTRAINT "equipment_assignments_equipment_id_fkey"
    FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "equipment_assignments" ADD CONSTRAINT "equipment_assignments_project_id_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "equipment_status_history" ADD CONSTRAINT "equipment_status_history_equipment_id_fkey"
    FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
