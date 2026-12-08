ALTER TABLE "auth_sessions" ADD COLUMN "scope_revision" UUID NOT NULL DEFAULT gen_random_uuid();

CREATE TYPE "copilot_draft_status" AS ENUM ('PROCESSING', 'READY', 'APPLIED', 'DISMISSED', 'FAILED');

CREATE TABLE "copilot_drafts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "scope_revision" UUID NOT NULL,
    "provider" VARCHAR(10) NOT NULL,
    "status" "copilot_draft_status" NOT NULL DEFAULT 'PROCESSING',
    "related_field" VARCHAR(10),
    "related_id" UUID,
    "task_count" INTEGER NOT NULL DEFAULT 0,
    "has_summary" BOOLEAN NOT NULL DEFAULT false,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "failure_code" VARCHAR(16),
    "approval_key" UUID,
    "receipt" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "copilot_drafts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "copilot_drafts_provider_check" CHECK ("provider" IN ('rules', 'mock', 'openai')),
    CONSTRAINT "copilot_drafts_count_check" CHECK ("task_count" BETWEEN 0 AND 8 AND "input_tokens" >= 0 AND "output_tokens" >= 0),
    CONSTRAINT "copilot_drafts_link_check" CHECK (
        ("related_field" IS NULL AND "related_id" IS NULL) OR
        ("related_field" IS NOT NULL AND "related_field" IN ('leadId', 'contactId', 'companyId', 'dealId') AND "related_id" IS NOT NULL)
    ),
    CONSTRAINT "copilot_drafts_receipt_check" CHECK (
        ("status" = 'APPLIED' AND "approval_key" IS NOT NULL AND "receipt" IS NOT NULL) OR
        ("status" <> 'APPLIED' AND "approval_key" IS NULL AND "receipt" IS NULL)
    ),
    CONSTRAINT "copilot_drafts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "copilot_drafts_organization_id_membership_id_fkey" FOREIGN KEY ("organization_id", "membership_id") REFERENCES "memberships"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "copilot_drafts_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "auth_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "copilot_drafts_organization_id_id_key" ON "copilot_drafts"("organization_id", "id");
CREATE INDEX "copilot_drafts_organization_id_expires_at_id_idx" ON "copilot_drafts"("organization_id", "expires_at", "id");
CREATE INDEX "copilot_drafts_organization_id_membership_id_idx" ON "copilot_drafts"("organization_id", "membership_id");
CREATE INDEX "copilot_drafts_session_id_idx" ON "copilot_drafts"("session_id");

CREATE TABLE "copilot_external_usage" (
    "day" DATE NOT NULL,
    "requests" INTEGER NOT NULL,
    CONSTRAINT "copilot_external_usage_pkey" PRIMARY KEY ("day"),
    CONSTRAINT "copilot_external_usage_requests_check" CHECK ("requests" BETWEEN 1 AND 50)
);
