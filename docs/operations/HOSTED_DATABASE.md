# Hosted preview database

Use a dedicated Neon project on the free plan and a database named `relavix_crm_hosted`. The project must contain only fictional hosted preview data. Record the project, branch and compute identities privately before any write. Keep the owner QA, local demonstration and verification databases separate.

## Provision the two roles

1. In Neon, select the direct endpoint for the intended project and database. Create the database there if needed, with the project’s existing migration owner. Use that same owner to run all Prisma migrations. Keep its credentials in the operator’s secret storage.
2. Connect with `psql` as the migration owner and verify the target against the Neon Console. Use `PGSSLMODE=verify-full` and a trusted root store for `psql`. Windows libpq needs a trusted PEM CA bundle path because its system-store setting cannot use the Windows certificate store. Use `-W` to enter the owner password at the hidden prompt. Never put a connection URL with credentials on the command line. [Neon TLS configuration](https://neon.com/docs/connect/connect-securely).
3. Run the following SQL only after verifying the dedicated target. Create the login once. Supply the unique runtime password from a masked operator prompt through a certificate-verified connection. Keep the SQL and password out of saved histories and logs. If the login exists after an interruption, inspect its privileges and reuse it instead of resetting it.

   ```sql
   SELECT current_database(), current_user;
   COMMENT ON DATABASE relavix_crm_hosted IS 'Relavix CRM isolated hosted fictional preview';
   CREATE ROLE relavix_runtime LOGIN PASSWORD '<unique-runtime-password>';
   ```

4. Save the password in the owner’s secret storage. Neon requires the password in the SQL statement over TLS and encrypts it at rest. Client-generated verifiers, including those from `psql`’s `\password` command, fail with `XX000`. Create the runtime role with SQL because default roles created through the Neon Console receive elevated privileges. See [Neon role management](https://neon.com/docs/manage/roles) and [secure Neon connections](https://neon.com/docs/connect/connect-securely).

## Apply and verify the schema

From the release checkout with dependencies installed from the lockfile, run Prisma using the direct migration-owner URL. Confirm the endpoint username, branch and database name against the Console before entering the URL. Use `sslmode=require&sslaccept=strict` for this locked Prisma migration engine. Its TLS parameters differ from the Node web runtime's. This PowerShell example sets the URL for the migration commands only and clears it afterward. [Prisma PostgreSQL connection options](https://www.prisma.io/docs/orm/overview/databases/postgresql#connection-url).

```powershell
try {
    $env:DATABASE_URL = [System.Net.NetworkCredential]::new(
        '',
        (Read-Host 'Direct Neon migration-owner URL' -AsSecureString)
    ).Password
    npm run db:deploy
    if ($LASTEXITCODE -ne 0) { throw 'Prisma deploy failed' }
    npm run db:status
    if ($LASTEXITCODE -ne 0) { throw 'Prisma migration status failed' }
} finally {
    Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
}
```

As the migration owner, use the same direct endpoint to apply the checked-in grant script. Substitute only the verified hostname and owner role. The script checks the database marker, database and schema object ownership, Prisma migration state, and runtime role attributes before granting access.

```powershell
$env:PGSSLMODE = 'verify-full'
$env:PGSSLROOTCERT = '<absolute-path-to-trusted-CA-bundle.pem>'
psql -X -W -h '<direct-neon-host>' -U '<migration-owner>' -d relavix_crm_hosted -v expected_database=relavix_crm_hosted -v 'expected_migrator=<migration-owner>' -f infra/hosted-database.sql
```

In Render, store only the direct `relavix_runtime` URL as `DATABASE_URL`. Use `sslmode=verify-full` as the URL's sole query parameter for the application and fixture's Node PostgreSQL driver. Remove Neon Console's `channel_binding` URL parameter if present because the locked Node driver requires separate programmatic configuration for that setting. Verify `GET /api/ready` and authenticated read and write requests, including team changes, activity, audit, sales and Local rules Copilot. `GET /api/health` checks the process independently of Neon. If the first readiness check times out after Neon has scaled to zero, allow the database to wake and retry a bounded number of times.

Runtime grants permit supported workflows, including membership removal and session cleanup. Activity and audit tables permit reads and inserts. The migration ledger, optional external Copilot usage, schema changes and operator retention commands are outside the application role. The API enforces tenant authorization across application tables.

## Prepare fictional reviewer access

Run `npm run db:generate` and `npm run build` from the same checkout before provisioning. The operator script connects directly to the marked Neon database and starts a temporary loopback-only API. It prepares two organizations, verifies sample reporting and role and tenant boundaries, and revokes its setup sessions. It never runs during application startup. Supply a new owner password and a different reviewer password, each using 20–128 printable ASCII characters without spaces. This example prompts for the secrets without echoing them or writing them to a file.

```powershell
try {
    $env:RELAVIX_HOSTED_FIXTURE_DATABASE_URL = [System.Net.NetworkCredential]::new(
        '', (Read-Host 'Direct Neon runtime URL with sslmode=verify-full' -AsSecureString)
    ).Password
    $env:RELAVIX_HOSTED_OWNER_PASSWORD = [System.Net.NetworkCredential]::new(
        '', (Read-Host 'New hosted Owner password' -AsSecureString)
    ).Password
    $env:RELAVIX_HOSTED_REVIEWER_PASSWORD = [System.Net.NetworkCredential]::new(
        '', (Read-Host 'New hosted reviewer password' -AsSecureString)
    ).Password
    node scripts/hosted-workspace.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Hosted fixture setup failed' }
} finally {
    Remove-Item Env:RELAVIX_HOSTED_FIXTURE_DATABASE_URL, Env:RELAVIX_HOSTED_OWNER_PASSWORD, Env:RELAVIX_HOSTED_REVIEWER_PASSWORD -ErrorAction SilentlyContinue
}
```

For a previously completed setup, append `--verify` and supply the original passphrases. If an interruption left partial records, keep the service closed to reviewers, preserve the database and inspect the failed stage. The script refuses to overwrite incomplete or unexpected data. Provide only the Member account `hosted-reviewer@example.test` to approved reviewers. Start in **Alder & Finch Studio**. Keep the operator account and passwords in separate secure storage. Do not copy any local QA users, passwords or records.

## Maintain and recover

- Before publishing a release with database changes, record the release SHA and current migration status. Take an operator-controlled backup using PostgreSQL client tools at least as new as the hosted server, and verify restoration in an isolated target. Keep backups encrypted, private, and outside Git. Check current [Neon restore limits](https://neon.com/docs/introduction/point-in-time-restore).
- Apply pending migrations once with the migration owner, reconcile the Prisma ledger, then rerun the grant script. Review its explicit table permissions whenever adding a model. Verify the runtime workflows before admitting reviewers. Render application startup uses the runtime role and does not apply schema migrations.
- If a release fails, check schema compatibility before restoring the previous application release. For a failed or incompatible migration, restrict reviewer traffic and preserve the existing database. Reconcile actual migration state and test recovery on an isolated restore before any production data change.
- If a secret is exposed, rotate it through the provider and update the corresponding operator or Render setting. Keep passwords and URLs out of logs and handoff reports.
