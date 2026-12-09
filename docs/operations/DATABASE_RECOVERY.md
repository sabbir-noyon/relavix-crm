# Database recovery and maintenance

A database target includes its cluster, host, login role, database name and environment. Verify identity and migration history before changing any existing target. The native development cluster is project-local on `127.0.0.1:55432`. Its normal app, sample, owner QA and automated verification databases serve different purposes.

## Upgrade an existing target

1. Stop application writes to the intended target using the relevant service manager. Preserve prior application artifacts and inspect process and database identity.
2. Export the intended connection and confirm `current_database()`, server address, server port and the rows in `_prisma_migrations`. Use a secure process environment or an approved client credential file. Avoid passing passwords on the command line.
3. Make a custom-format archive with `pg_dump -h <verified-host> -p <verified-port> -U <backup-role> -Fc --file=<archive> --dbname=<verified-source>` using explicitly selected host, port and role. Keep the archive out of source control. Check `pg_restore --list <archive>`, then rehearse a full restore into a different, freshly created database.
4. Generate the client, set `DATABASE_URL` to the verified target and run `npm run db:deploy`, followed by `npm run db:status`. Never use a reset command on an existing workspace database.
5. Confirm the migration count and checksums, verify representative business records and service health, and reopen traffic. Upgrade a six-migration local application database using this sequence so both the Copilot review migration and later operational migrations are applied in order.

## Restore rehearsal

Create a new empty destination in the intended cluster. Confirm its identity and that it contains no application objects. Run `pg_restore -h <verified-host> -p <verified-port> -U <restore-role> --exit-on-error --dbname=<new-empty-destination> <archive>`. For a different cluster, use reviewed ownership and privilege mappings, and validate on the destination rather than assuming the original grants carried over. Compare migration history, counts, tenant-qualified links and representative decimal values and calendar dates. Run Prisma status and a schema diff against the restored database.

If migration or restore fails, preserve logs and both databases. Diagnose the specific operation before retrying. A fresh restore rehearsal verifies recoverability of the sampled archive. It does not prove point-in-time recovery, backup scheduling or production recovery time.

## Retention

Expired session and review metadata can be pruned with the explicit operator command. Preserve active sessions and the full supported Copilot replay window. Audit and activity records, invitations and business records remain outside the prune policy. See the command below after building the API.

```powershell
$env:RELAVIX_RETENTION_DATABASE_URL = '<verified PostgreSQL connection>'
npm.cmd run db:prune -w @relavix/api -- --database=relavix_crm
npm.cmd run db:prune -w @relavix/api -- --database=relavix_crm --apply --batch-size=100
```

Dry-run first. Each apply invocation processes bounded batches. Repeat under operator supervision when the result reaches a batch ceiling. There is no automatic scheduler. Long-running installations need a deliberate maintenance schedule, credentials with only the required privileges and monitoring for stale records or failed runs.
