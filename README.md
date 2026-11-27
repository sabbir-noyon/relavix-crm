# Relavix CRM

Relavix CRM is a web application for managing sales relationships. The foundation provides a web shell, service health checks, an OpenAPI document and a PostgreSQL migration.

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

Run `npm.cmd run dev:api` and `npm.cmd run dev:web` in separate terminals. Restart the API command after server source changes. Open `http://127.0.0.1:43100` and follow **System status** to check application connectivity.

| Endpoint                | Purpose                                                                    |
| ----------------------- | -------------------------------------------------------------------------- |
| `GET /api/health`       | API liveness                                                               |
| `GET /api/ready`        | PostgreSQL connectivity. Returns HTTP 503 when the connection check fails. |
| `GET /api/openapi.json` | OpenAPI document                                                           |

The web dev server forwards `/api` to `127.0.0.1:43101`. When running the API alone, call its endpoints directly on port `43101`. Exported environment variables take precedence over the root `.env`.

## Verify changes

```powershell
npm.cmd run db:generate
npm.cmd run check
```

`check` runs formatting, lint, TypeScript checks, tests and both builds. CI also applies migrations on a dedicated PostgreSQL instance and checks the running API. After a schema change, commit the reviewed SQL migration with the schema. `db:deploy` applies committed migrations and `db:status` reports migration state.

See [ADR 001](docs/architecture/ADR-001-stack.md) for the stack and local architecture.
