BEGIN;

CREATE TYPE lead_status AS ENUM ('NEW', 'CONTACTED', 'QUALIFIED', 'LOST');
CREATE UNIQUE INDEX memberships_organization_id_id_key ON memberships (organization_id, id);

CREATE TABLE companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    name VARCHAR(160) NOT NULL CHECK (length(btrim(name)) > 0),
    assignee_id UUID,
    archived_at TIMESTAMPTZ(3),
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(3) NOT NULL,
    phone VARCHAR(40),
    website VARCHAR(2048),
    FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (organization_id, assignee_id) REFERENCES memberships (organization_id, id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX companies_organization_id_id_key ON companies (organization_id, id);
CREATE INDEX companies_organization_id_archived_at_created_at_id_idx ON companies (organization_id, archived_at, created_at, id);
CREATE INDEX companies_organization_id_assignee_id_idx ON companies (organization_id, assignee_id);

CREATE TABLE contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    name VARCHAR(160) NOT NULL CHECK (length(btrim(name)) > 0),
    assignee_id UUID,
    archived_at TIMESTAMPTZ(3),
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(3) NOT NULL,
    phone VARCHAR(40),
    email VARCHAR(254), company_id UUID,
    FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (organization_id, assignee_id) REFERENCES memberships (organization_id, id) ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (organization_id, company_id) REFERENCES companies (organization_id, id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX contacts_organization_id_id_key ON contacts (organization_id, id);
CREATE INDEX contacts_organization_id_archived_at_created_at_id_idx ON contacts (organization_id, archived_at, created_at, id);
CREATE INDEX contacts_organization_id_assignee_id_idx ON contacts (organization_id, assignee_id);
CREATE INDEX contacts_organization_id_company_id_idx ON contacts (organization_id, company_id);

CREATE TABLE leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    name VARCHAR(160) NOT NULL CHECK (length(btrim(name)) > 0),
    assignee_id UUID,
    archived_at TIMESTAMPTZ(3),
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(3) NOT NULL,
    phone VARCHAR(40),
    email VARCHAR(254), company_id UUID, source VARCHAR(100), notes VARCHAR(4000), status lead_status NOT NULL DEFAULT 'NEW',
    FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (organization_id, assignee_id) REFERENCES memberships (organization_id, id) ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (organization_id, company_id) REFERENCES companies (organization_id, id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX leads_organization_id_id_key ON leads (organization_id, id);
CREATE INDEX leads_organization_id_archived_at_created_at_id_idx ON leads (organization_id, archived_at, created_at, id);
CREATE INDEX leads_organization_id_assignee_id_idx ON leads (organization_id, assignee_id);
CREATE INDEX leads_organization_id_company_id_idx ON leads (organization_id, company_id);

CREATE INDEX leads_organization_id_status_archived_at_created_at_id_idx ON leads (organization_id, status, archived_at, created_at, id);

CREATE TABLE customer_activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations (id) ON DELETE RESTRICT ON UPDATE CASCADE,
    actor_id UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE,
    entity_type VARCHAR(20) NOT NULL CHECK (entity_type IN ('COMPANY', 'CONTACT', 'LEAD')),
    entity_id UUID NOT NULL,
    action VARCHAR(20) NOT NULL CHECK (action IN ('CREATED', 'UPDATED', 'ARCHIVED', 'RESTORED')),
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX customer_activities_organization_id_entity_type_entity_id_c_idx
    ON customer_activities (organization_id, entity_type, entity_id, created_at);

COMMIT;
