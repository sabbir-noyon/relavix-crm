# Relavix CRM

Relavix CRM is a web application for managing customer relationships, sales pipelines and follow-up work. Each organization has its own leads, contacts, companies, deals, tasks, notes, reports and history.

## Set up on Windows

Install Node.js 24 LTS (24.15 or later on the 24 line) with npm 11. For PostgreSQL, use either Docker with Compose or installed PostgreSQL 18 command-line tools. Run commands from the repository root in PowerShell.

```powershell
node --version
npm.cmd --version
npm.cmd ci
Copy-Item .env.example .env
```

Replace both password placeholders in `.env` with a local development password. Use the literal password for `POSTGRES_PASSWORD` and percent-encode it in `DATABASE_URL`. A password composed of letters and numbers needs no URL escaping. The example uses loopback port `55432`, database `relavix_crm` and role `relavix_crm_local`. Keep `.env` local.

### Start PostgreSQL

With Docker, start the database and check its status.

```powershell
docker compose --env-file .env -f infra/compose.yaml up -d
docker compose --env-file .env -f infra/compose.yaml ps
```

With native PostgreSQL 18, set `POSTGRES_PASSWORD` in the PowerShell process to the same literal value as in `.env`, then start the dedicated cluster. Add `-PostgresBin` with the PostgreSQL 18 `bin` path if its tools are outside PATH.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\infra\postgres-local.ps1 -Action Start
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\infra\postgres-local.ps1 -Action Status
```

Use one PostgreSQL option at a time because both bind `127.0.0.1:55432`. Native data stays under `.local/` and Compose uses a named volume. Keep the initial password for subsequent starts. To stop the native cluster, repeat the PowerShell command with `-Action Stop` from the same Windows account that started it. For Compose, run `docker compose --env-file .env -f infra/compose.yaml stop`.

### Apply migrations and start the application

```powershell
npm.cmd run db:generate
npm.cmd run db:deploy
npm.cmd run db:status
```

Run `npm.cmd run dev:api` and `npm.cmd run dev:web` in separate terminals. Restart the API command after server source changes. Open `http://127.0.0.1:43100` to create an account and its first organization. Open **System status** to check application connectivity.

| Endpoint                | Purpose                                                                    |
| ----------------------- | -------------------------------------------------------------------------- |
| `GET /api/health`       | API liveness                                                               |
| `GET /api/ready`        | PostgreSQL connectivity. Returns HTTP 503 when the connection check fails. |
| `GET /api/openapi.json` | OpenAPI document                                                           |

The web dev server forwards `/api` to `127.0.0.1:43101`. Exported environment variables take precedence over the root `.env`. Set `APP_ORIGIN` to the exact browser origin, with no trailing slash. It defaults to `http://127.0.0.1:43100`. Use an HTTPS origin for production configuration. Browser mutations require the configured origin and `X-Relavix-Request: 1`.

### Workspace and appearance

Use **Appearance** in the header to select System, Light or Dark. The preference stays in the browser. On narrow screens, open the sidebar with the navigation button. Use the account menu to open your profile or sign out. Record details and editing open in a drawer, and archive confirmations keep the record name visible before the change.

For a local walkthrough, create a fictional organization and add a company, a contact and a lead. Link a deal to the company, move it on Pipeline and add a related task or note. Check **Overview** and **Reports** for the resulting totals, and use **View activity** on a record to verify the change. An owner or admin can review organization changes in **Audit log**.

See [ADR 006](docs/architecture/ADR-006-workspace-interface.md) for the frontend design and integration boundaries.

### Invite a teammate locally

Open **Invitations**, enter the teammate's account email and create an invitation. Copy the link displayed once and share it privately with the intended recipient. In a separate browser profile, open the link and sign in or create an account using that email. Accept the invitation and use the organization selector to switch between verified memberships.

Invitations expire after 48 hours, can be revoked, and are single-use. The local flow uses manual link delivery. Sessions expire after seven days and signing out revokes the current session. Account email management and password recovery need a verified delivery flow.

## Customer records

Use **Leads**, **Contacts** or **Companies** in the active organization. Each list supports searching and paging. Leads can be filtered by status, and leads and contacts can be filtered by linked company. Owners and admins can assign records to a current organization member. Members create records assigned to themselves and can edit their own active records.

Owners and admins can archive and restore records. Company archival preserves existing lead and contact links. Select an active company when adding or changing a link.

The REST paths are under `/api/organizations/:organizationId`. Lists accept `q`, `after` and `archived=true`. Lead lists also accept `status`, and lead and contact lists accept `companyId`. An archive request uses `DELETE /:recordId` on the relevant collection and restore uses `POST /:recordId/restore`.

## Deals, pipeline, tasks and notes

Open **Deals** to create a deal with an explicit currency, decimal value, optional customer links and expected close date. **Pipeline** shows the organization's ordered sales stages. Each deal card has a stage selector and **Move stage** button. Closed deals reopen into an open stage before changing their closing outcome.

**Tasks** supports assignment, priority, calendar due dates and completion. **Notes** stores attributed plain text. A task or note can link to one lead, contact, company or deal. Owners and admins can archive and restore these records. Members create self-assigned records and edit their own active records.

Writes include the record version. If another operation changed a record, refresh it before retrying. Dates are calendar dates with no time-zone conversion. Supported currencies are USD, EUR, GBP, BDT and JPY. Values use exact decimal strings, with whole values for JPY.

See [ADR 004](docs/architecture/ADR-004-sales-and-work.md) for lifecycle, integrity and retention decisions.

## Copilot

Open **Copilot**, enter meeting notes, and choose an optional active CRM record. **Process notes** prepares an editable summary and suggested tasks. Select the actions you want, check the assignees and dates, and choose **Review approval**. Only the confirmed selection creates CRM records. The receipt links to the saved tasks and notes.

For a local walkthrough, use fictional notes such as:

```text
The team confirmed the revised scope.
Action: Send the revised quotation by 2027-02-03.
We will call back the warehouse tomorrow.
Risk: Supplier approval is pending.
```

The default **Local rules** mode uses deterministic English text processing. Relative dates remain text for review. **Disabled** keeps normal CRM available, and **Simulated results** is intended for fictional verification. OpenAI is separately gated and optional. See [ADR 007](docs/architecture/ADR-007-copilot.md) for privacy, limits, provider status and future activation.

## Dashboard, reports and history

**Overview** summarizes customer records, pipeline stages, open and won deal values, and task deadlines. **Reports** adds UTC creation dates, assignee and module status filters. Results describe the current state of records created in the selected period. Archived records have separate counts and are excluded from stage distributions, monetary values and due-date summaries. Deal values stay separate by currency.

**Activity** shows customer, sales and work changes, including deal stage moves. Select **View activity** from a record's details to see its history, or filter Activity by record type and ID. **Audit log** is available to owners and admins. It shows supported organization, membership, ownership and invitation changes from the audit migration onward.

See the metric definitions, permissions and retention rules in [ADR 005](docs/architecture/ADR-005-reporting-and-history.md).

## Open the fictional sample workspace

Use the native Relavix PostgreSQL cluster and build both applications. Prepare the isolated sample database from the product root.

```powershell
npm.cmd run build
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\infra\sample-workspace.ps1 -Action Initialize
```

The command migrates and populates the marked `relavix_crm_demo` database. It leaves the ordinary database and owner QA separate. Repeating initialization with the same local passphrase preserves existing sample changes. If a seed was interrupted before completion, inspect it first. To start over, stop the sample API and use `-Action Rotate` with the same script. Rotation archives only the marked sample database under a timestamped name, then initializes a new one. The previous sample is retained.

From the product root, start or stop the compiled local workspace with the checked-in launcher.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\infra\workspace-local.ps1 -Action Start -Workspace Sample
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\infra\workspace-local.ps1 -Action Status
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\infra\workspace-local.ps1 -Action Stop
```

Use `-Workspace Application` for the ordinary local database after confirming its migration status. The launcher uses localhost, checks the selected database and its applied migration names, and does not run migrations or reseed on startup. If PostgreSQL was already running when the launcher first started, the launcher leaves it running on Stop. Start/stop the dedicated cluster separately as described above. On the marked sample database, sign in at `http://127.0.0.1:43100/login` as `sample-owner@example.test` using the passphrase in ignored `.local/sample-workspace-passphrase`. Start in **Sample Cedar Commercial Interiors**. The sample also includes `sample-admin@example.test` and `sample-member@example.test`. These identities and records are fictional and intended for local presentation.

If the sample passphrase file is lost, first restore it from private storage. Without a copy, stop the sample API and use the guarded sample rotation described above. It preserves the previous sample under its archive name and generates local credentials for a fresh fictional workspace. Existing ordinary and owner data are not sample rotation targets.

See the [system diagrams](docs/architecture/SYSTEM.md), [operator deployment guide](docs/operations/DEPLOYMENT.md), [backup and recovery procedures](docs/operations/DATABASE_RECOVERY.md) and [release history](CHANGELOG.md).

## Verify changes

```powershell
npm.cmd run db:generate
npm.cmd run check
```

`check` runs formatting, lint, TypeScript checks, tests and both builds. CI migrates its isolated PostgreSQL instance, runs all HTTP integration suites, including reporting and history, then checks the running API. After a schema change, commit the reviewed SQL migration with the schema. `db:deploy` applies committed migrations and `db:status` reports migration state.

For the HTTP integration suites on Windows, provision a scratch database on the dedicated Relavix cluster. Use a separate terminal and substitute the URL-encoded password. The suites create synthetic accounts and organizations in that database.

```powershell
createdb -h 127.0.0.1 -p 55432 -U relavix_crm_local relavix_crm_phase1_test
$env:RELAVIX_INTEGRATION_DATABASE_URL = 'postgresql://relavix_crm_local:replace-with-local-password@127.0.0.1:55432/relavix_crm_phase1_test'
$env:DATABASE_URL = $env:RELAVIX_INTEGRATION_DATABASE_URL
npm.cmd run db:deploy
npm.cmd run check
```

Without `RELAVIX_INTEGRATION_DATABASE_URL`, the PostgreSQL-backed suites are skipped. They accept only the named loopback integration or CI databases. Use the application setup terminal to run the normal local environment.

See the architecture records for the [stack](docs/architecture/ADR-001-stack.md), [sessions and tenancy](docs/architecture/ADR-002-sessions-and-tenancy.md) and [customer record ownership and retention](docs/architecture/ADR-003-customer-records.md).

## Troubleshooting

If readiness fails, confirm the intended cluster process, loopback ports and the database in the API terminal's connection URL. Run `npm.cmd run db:status` before reopening the app. For an interrupted sample setup, preserve the failed database and inspect the first error before retrying or rotating. For a 403 on browser writes, check the exact proxy origin and ensure the browser request marker is forwarded. If the application reports a version conflict, reload the affected record before retrying.
