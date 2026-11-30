BEGIN;

-- CreateEnum
CREATE TYPE "pipeline_stage_kind" AS ENUM ('OPEN', 'WON', 'LOST');

-- CreateEnum
CREATE TYPE "task_status" AS ENUM ('OPEN', 'DONE');

-- CreateEnum
CREATE TYPE "task_priority" AS ENUM ('LOW', 'NORMAL', 'HIGH');

-- CreateTable
CREATE TABLE "pipelines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,

    CONSTRAINT "pipelines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pipeline_stages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "pipeline_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" "pipeline_stage_kind" NOT NULL,

    CONSTRAINT "pipeline_stages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "assignee_id" UUID,
    "archived_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "stage_id" UUID NOT NULL,
    "expected_close_date" DATE,
    "contact_id" UUID,
    "company_id" UUID,

    CONSTRAINT "deals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "assignee_id" UUID,
    "archived_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "description" VARCHAR(4000),
    "status" "task_status" NOT NULL DEFAULT 'OPEN',
    "priority" "task_priority" NOT NULL DEFAULT 'NORMAL',
    "due_date" DATE,
    "lead_id" UUID,
    "contact_id" UUID,
    "company_id" UUID,
    "deal_id" UUID,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "assignee_id" UUID,
    "archived_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "body" VARCHAR(10000) NOT NULL,
    "author_id" UUID NOT NULL,
    "lead_id" UUID,
    "contact_id" UUID,
    "company_id" UUID,
    "deal_id" UUID,

    CONSTRAINT "notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_activities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "entity_type" VARCHAR(20) NOT NULL,
    "entity_id" UUID NOT NULL,
    "action" VARCHAR(20) NOT NULL,
    "from_stage_id" UUID,
    "to_stage_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_activities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pipelines_organization_id_key" ON "pipelines"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "pipelines_organization_id_id_key" ON "pipelines"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "pipeline_stages_organization_id_id_key" ON "pipeline_stages"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "pipeline_stages_organization_id_pipeline_id_position_key" ON "pipeline_stages"("organization_id", "pipeline_id", "position");

-- CreateIndex
CREATE INDEX "deals_organization_id_archived_at_created_at_id_idx" ON "deals"("organization_id", "archived_at", "created_at", "id");

-- CreateIndex
CREATE INDEX "deals_organization_id_assignee_id_idx" ON "deals"("organization_id", "assignee_id");

-- CreateIndex
CREATE INDEX "deals_organization_id_contact_id_idx" ON "deals"("organization_id", "contact_id");

-- CreateIndex
CREATE INDEX "deals_organization_id_company_id_idx" ON "deals"("organization_id", "company_id");

-- CreateIndex
CREATE INDEX "deals_organization_id_stage_id_archived_at_created_at_id_idx" ON "deals"("organization_id", "stage_id", "archived_at", "created_at", "id");

-- CreateIndex
CREATE INDEX "deals_organization_id_currency_idx" ON "deals"("organization_id", "currency");

-- CreateIndex
CREATE UNIQUE INDEX "deals_organization_id_id_key" ON "deals"("organization_id", "id");

-- CreateIndex
CREATE INDEX "tasks_organization_id_archived_at_created_at_id_idx" ON "tasks"("organization_id", "archived_at", "created_at", "id");

-- CreateIndex
CREATE INDEX "tasks_organization_id_assignee_id_idx" ON "tasks"("organization_id", "assignee_id");

-- CreateIndex
CREATE INDEX "tasks_organization_id_lead_id_idx" ON "tasks"("organization_id", "lead_id");

-- CreateIndex
CREATE INDEX "tasks_organization_id_contact_id_idx" ON "tasks"("organization_id", "contact_id");

-- CreateIndex
CREATE INDEX "tasks_organization_id_company_id_idx" ON "tasks"("organization_id", "company_id");

-- CreateIndex
CREATE INDEX "tasks_organization_id_deal_id_idx" ON "tasks"("organization_id", "deal_id");

-- CreateIndex
CREATE INDEX "tasks_organization_id_status_priority_archived_at_created_a_idx" ON "tasks"("organization_id", "status", "priority", "archived_at", "created_at", "id");

-- CreateIndex
CREATE INDEX "tasks_organization_id_due_date_idx" ON "tasks"("organization_id", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_organization_id_id_key" ON "tasks"("organization_id", "id");

-- CreateIndex
CREATE INDEX "notes_organization_id_archived_at_created_at_id_idx" ON "notes"("organization_id", "archived_at", "created_at", "id");

-- CreateIndex
CREATE INDEX "notes_organization_id_assignee_id_idx" ON "notes"("organization_id", "assignee_id");

-- CreateIndex
CREATE INDEX "notes_organization_id_lead_id_idx" ON "notes"("organization_id", "lead_id");

-- CreateIndex
CREATE INDEX "notes_organization_id_contact_id_idx" ON "notes"("organization_id", "contact_id");

-- CreateIndex
CREATE INDEX "notes_organization_id_company_id_idx" ON "notes"("organization_id", "company_id");

-- CreateIndex
CREATE INDEX "notes_organization_id_deal_id_idx" ON "notes"("organization_id", "deal_id");

-- CreateIndex
CREATE UNIQUE INDEX "notes_organization_id_id_key" ON "notes"("organization_id", "id");

-- CreateIndex
CREATE INDEX "sales_activities_organization_id_entity_type_entity_id_crea_idx" ON "sales_activities"("organization_id", "entity_type", "entity_id", "created_at");

-- AddForeignKey
ALTER TABLE "pipelines" ADD CONSTRAINT "pipelines_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pipeline_stages" ADD CONSTRAINT "pipeline_stages_organization_id_pipeline_id_fkey" FOREIGN KEY ("organization_id", "pipeline_id") REFERENCES "pipelines"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_organization_id_stage_id_fkey" FOREIGN KEY ("organization_id", "stage_id") REFERENCES "pipeline_stages"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_organization_id_assignee_id_fkey" FOREIGN KEY ("organization_id", "assignee_id") REFERENCES "memberships"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_organization_id_contact_id_fkey" FOREIGN KEY ("organization_id", "contact_id") REFERENCES "contacts"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_organization_id_company_id_fkey" FOREIGN KEY ("organization_id", "company_id") REFERENCES "companies"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_organization_id_assignee_id_fkey" FOREIGN KEY ("organization_id", "assignee_id") REFERENCES "memberships"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_organization_id_lead_id_fkey" FOREIGN KEY ("organization_id", "lead_id") REFERENCES "leads"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_organization_id_contact_id_fkey" FOREIGN KEY ("organization_id", "contact_id") REFERENCES "contacts"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_organization_id_company_id_fkey" FOREIGN KEY ("organization_id", "company_id") REFERENCES "companies"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_organization_id_deal_id_fkey" FOREIGN KEY ("organization_id", "deal_id") REFERENCES "deals"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_organization_id_assignee_id_fkey" FOREIGN KEY ("organization_id", "assignee_id") REFERENCES "memberships"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_organization_id_lead_id_fkey" FOREIGN KEY ("organization_id", "lead_id") REFERENCES "leads"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_organization_id_contact_id_fkey" FOREIGN KEY ("organization_id", "contact_id") REFERENCES "contacts"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_organization_id_company_id_fkey" FOREIGN KEY ("organization_id", "company_id") REFERENCES "companies"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_organization_id_deal_id_fkey" FOREIGN KEY ("organization_id", "deal_id") REFERENCES "deals"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_activities" ADD CONSTRAINT "sales_activities_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_activities" ADD CONSTRAINT "sales_activities_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_activities" ADD CONSTRAINT "sales_activities_organization_id_from_stage_id_fkey" FOREIGN KEY ("organization_id", "from_stage_id") REFERENCES "pipeline_stages"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_activities" ADD CONSTRAINT "sales_activities_organization_id_to_stage_id_fkey" FOREIGN KEY ("organization_id", "to_stage_id") REFERENCES "pipeline_stages"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Keep date-independent monetary and version invariants in the database.
ALTER TABLE "deals"
    ADD CONSTRAINT "deals_title_nonblank" CHECK (btrim("title") <> ''),
    ADD CONSTRAINT "deals_positive_version" CHECK ("version" > 0),
    ADD CONSTRAINT "deals_supported_currency" CHECK ("currency" IN ('USD', 'EUR', 'GBP', 'BDT', 'JPY')),
    ADD CONSTRAINT "deals_value_range" CHECK ("value" BETWEEN 0 AND 999999999999.99),
    ADD CONSTRAINT "deals_jpy_whole_value" CHECK ("currency" <> 'JPY' OR "value" = trunc("value"));

ALTER TABLE "pipeline_stages"
    ADD CONSTRAINT "pipeline_stages_positive_position" CHECK ("position" > 0);

ALTER TABLE "tasks"
    ADD CONSTRAINT "tasks_title_nonblank" CHECK (btrim("title") <> ''),
    ADD CONSTRAINT "tasks_positive_version" CHECK ("version" > 0),
    ADD CONSTRAINT "tasks_single_related_record" CHECK (num_nonnulls("lead_id", "contact_id", "company_id", "deal_id") <= 1);

ALTER TABLE "notes"
    ADD CONSTRAINT "notes_title_nonblank" CHECK (btrim("title") <> ''),
    ADD CONSTRAINT "notes_body_nonblank" CHECK (btrim("body") <> ''),
    ADD CONSTRAINT "notes_positive_version" CHECK ("version" > 0),
    ADD CONSTRAINT "notes_single_related_record" CHECK (num_nonnulls("lead_id", "contact_id", "company_id", "deal_id") <= 1);

ALTER TABLE "sales_activities"
    ADD CONSTRAINT "sales_activities_entity_type" CHECK ("entity_type" IN ('DEAL', 'TASK', 'NOTE')),
    ADD CONSTRAINT "sales_activities_action" CHECK ("action" IN ('CREATED', 'UPDATED', 'STAGE_CHANGED', 'ARCHIVED', 'RESTORED')),
    ADD CONSTRAINT "sales_activities_stage_change_shape" CHECK (
        (
            "action" = 'STAGE_CHANGED' AND "entity_type" = 'DEAL'
            AND "from_stage_id" IS NOT NULL AND "to_stage_id" IS NOT NULL
            AND "from_stage_id" <> "to_stage_id"
        )
        OR ("action" <> 'STAGE_CHANGED' AND "from_stage_id" IS NULL AND "to_stage_id" IS NULL)
    );

COMMIT;
