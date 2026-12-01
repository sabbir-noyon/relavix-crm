BEGIN;

-- Activity paging covers the tenant feed, a record type and an individual record.
CREATE INDEX customer_activities_organization_id_created_at_id_idx
    ON customer_activities (organization_id, created_at, id);
CREATE INDEX customer_activities_org_type_time_idx
    ON customer_activities (organization_id, entity_type, created_at, id);
CREATE INDEX customer_activities_org_record_time_idx
    ON customer_activities (organization_id, entity_type, entity_id, created_at, id);
DROP INDEX customer_activities_organization_id_entity_type_entity_id_c_idx;

CREATE INDEX sales_activities_organization_id_created_at_id_idx
    ON sales_activities (organization_id, created_at, id);
CREATE INDEX sales_activities_org_type_time_idx
    ON sales_activities (organization_id, entity_type, created_at, id);
CREATE INDEX sales_activities_org_record_time_idx
    ON sales_activities (organization_id, entity_type, entity_id, created_at, id);
DROP INDEX sales_activities_organization_id_entity_type_entity_id_crea_idx;

CREATE TYPE audit_action AS ENUM (
    'ORGANIZATION_CREATED', 'ORGANIZATION_RENAMED',
    'MEMBERSHIP_ROLE_CHANGED', 'MEMBERSHIP_REMOVED', 'OWNERSHIP_TRANSFERRED',
    'INVITATION_CREATED', 'INVITATION_REVOKED', 'INVITATION_ACCEPTED'
);

CREATE TABLE audit_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations (id) ON DELETE RESTRICT ON UPDATE CASCADE,
    actor_id UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE,
    action audit_action NOT NULL,
    entity_id UUID NOT NULL,
    previous_role membership_role,
    new_role membership_role,
    cleared_assignments INTEGER,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT audit_events_metadata_shape CHECK ((
        CASE action
            WHEN 'ORGANIZATION_CREATED' THEN
                entity_id = organization_id AND previous_role IS NULL AND new_role IS NULL
            WHEN 'ORGANIZATION_RENAMED' THEN
                entity_id = organization_id AND previous_role IS NULL AND new_role IS NULL
            WHEN 'MEMBERSHIP_ROLE_CHANGED' THEN
                previous_role IN ('ADMIN', 'MEMBER') AND new_role IN ('ADMIN', 'MEMBER')
                AND previous_role <> new_role
            WHEN 'MEMBERSHIP_REMOVED' THEN
                previous_role IN ('ADMIN', 'MEMBER') AND new_role IS NULL
            WHEN 'OWNERSHIP_TRANSFERRED' THEN
                previous_role IN ('ADMIN', 'MEMBER') AND new_role = 'OWNER'
            WHEN 'INVITATION_CREATED' THEN
                previous_role IS NULL AND new_role IN ('ADMIN', 'MEMBER')
            WHEN 'INVITATION_REVOKED' THEN
                previous_role IN ('ADMIN', 'MEMBER') AND new_role IS NULL
            WHEN 'INVITATION_ACCEPTED' THEN
                previous_role IS NULL AND new_role IN ('ADMIN', 'MEMBER')
        END
        AND CASE WHEN action = 'MEMBERSHIP_REMOVED'
            THEN cleared_assignments >= 0
            ELSE cleared_assignments IS NULL
        END
    ) IS TRUE)
);

CREATE INDEX audit_events_organization_id_created_at_id_idx
    ON audit_events (organization_id, created_at, id);

COMMIT;
