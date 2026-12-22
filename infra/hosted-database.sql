\set ON_ERROR_STOP on

-- Run as the migrator after applying migrations to the dedicated hosted database.
BEGIN;
SELECT set_config('relavix.expected_database', :'expected_database', true),
       set_config('relavix.expected_migrator', :'expected_migrator', true);

DO $$
DECLARE
  runtime_role pg_catalog.pg_roles%ROWTYPE;
BEGIN
  IF current_database() <> 'relavix_crm_hosted'
    OR current_database() <> current_setting('relavix.expected_database')
    OR current_user <> current_setting('relavix.expected_migrator')
    OR current_user <> session_user
    OR current_user = 'relavix_runtime'
    OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_database
      WHERE datname = current_database()
        AND pg_catalog.pg_get_userbyid(datdba) = current_user
        AND pg_catalog.shobj_description(oid, 'pg_database') = 'Relavix CRM isolated hosted fictional preview'
    )
  THEN
    RAISE EXCEPTION 'Connect directly to the marked Relavix hosted database as its migration owner';
  END IF;

  SELECT * INTO runtime_role FROM pg_catalog.pg_roles WHERE rolname = 'relavix_runtime';
  IF NOT FOUND OR NOT runtime_role.rolcanlogin OR runtime_role.rolsuper
    OR runtime_role.rolcreatedb OR runtime_role.rolcreaterole OR runtime_role.rolreplication
    OR runtime_role.rolbypassrls OR EXISTS (
      SELECT 1 FROM pg_catalog.pg_auth_members WHERE member = runtime_role.oid
    )
  THEN
    RAISE EXCEPTION 'Create relavix_runtime as a dedicated SQL login with no privileged attributes or role memberships';
  END IF;

  IF pg_catalog.to_regclass('public._prisma_migrations') IS NULL
    OR EXISTS (
      SELECT 1 FROM pg_catalog.pg_class AS relation
      JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'public'
        AND relation.relkind IN ('r', 'p', 'S', 'v', 'm', 'f')
        AND pg_catalog.pg_get_userbyid(relation.relowner) <> current_user
    )
  THEN
    RAISE EXCEPTION 'Apply Prisma migrations as the intended migration owner before configuring runtime grants';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public._prisma_migrations
    WHERE finished_at IS NULL AND rolled_back_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Resolve the unfinished Prisma migration before configuring runtime grants';
  END IF;
END;
$$;

REVOKE CREATE, TEMPORARY ON DATABASE :"expected_database" FROM PUBLIC, relavix_runtime;
GRANT CONNECT ON DATABASE :"expected_database" TO relavix_runtime;
REVOKE CREATE ON SCHEMA public FROM PUBLIC, relavix_runtime;
GRANT USAGE ON SCHEMA public TO relavix_runtime;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM PUBLIC, relavix_runtime;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, relavix_runtime;

GRANT SELECT, INSERT, UPDATE ON
  public.organizations, public.users, public.invitations, public.companies, public.contacts,
  public.leads, public.deals, public.tasks, public.notes, public.copilot_drafts
TO relavix_runtime;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.memberships, public.auth_sessions TO relavix_runtime;

GRANT SELECT, INSERT ON
  public.pipelines, public.pipeline_stages,
  public.customer_activities, public.sales_activities, public.audit_events
TO relavix_runtime;

-- The Local rules provider does not need copilot_external_usage.
-- Keep grant drift from silently opening schema creation, ledger access, or history changes.
DO $$
BEGIN
  IF pg_catalog.has_database_privilege('relavix_runtime', current_database(), 'CREATE, TEMPORARY')
    OR pg_catalog.has_schema_privilege('relavix_runtime', 'public', 'CREATE')
    OR pg_catalog.has_table_privilege('relavix_runtime', 'public._prisma_migrations', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
    OR pg_catalog.has_any_column_privilege('relavix_runtime', 'public._prisma_migrations', 'SELECT, INSERT, UPDATE, REFERENCES')
    OR pg_catalog.has_table_privilege('relavix_runtime', 'public.copilot_external_usage', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
    OR pg_catalog.has_any_column_privilege('relavix_runtime', 'public.copilot_external_usage', 'SELECT, INSERT, UPDATE, REFERENCES')
    OR EXISTS (
      SELECT 1 FROM unnest(ARRAY[
        'public.customer_activities', 'public.sales_activities', 'public.audit_events'
      ]) AS history(relation)
      WHERE pg_catalog.has_table_privilege('relavix_runtime', relation, 'UPDATE, DELETE, TRUNCATE, TRIGGER')
        OR pg_catalog.has_any_column_privilege('relavix_runtime', relation, 'UPDATE')
    )
  THEN
    RAISE EXCEPTION 'Effective runtime grants exceed the hosted preview permissions';
  END IF;
END;
$$;

COMMIT;
