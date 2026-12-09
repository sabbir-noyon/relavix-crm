BEGIN;

CREATE INDEX "copilot_drafts_expires_at_id_idx" ON "copilot_drafts"("expires_at", "id");
CREATE INDEX "auth_sessions_expires_at_id_idx" ON "auth_sessions"("expires_at", "id");
DROP INDEX "auth_sessions_expires_at_idx";

COMMIT;
