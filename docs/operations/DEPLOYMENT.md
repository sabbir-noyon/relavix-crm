# Deployment preparation

Relavix's supported release-candidate topology is one API process, a same-origin HTTPS reverse proxy serving the compiled web assets, and one private persistent PostgreSQL 18 database. Use Node.js 24 LTS with npm 11. The project is locally runnable. Public deployment and live external model operation remain separate decisions.

## Build and route

Install from the lockfile with `npm ci`, generate the Prisma client with `npm run db:generate`, and run `npm run check` against an isolated migrated PostgreSQL database. For serving, use `apps/web/dist` and start the compiled API with `node apps/api/dist/main.js`. Install the locked API runtime dependencies where the compiled application can resolve them. Use an independent release directory and preserve the previous release until rollback is validated.

Serve static assets and fall back to `index.html` for browser routes. Proxy `/api/` to `127.0.0.1:43101` on the same host. Preserve the path, browser Origin and Relavix request marker. Do not proxy all requests to the SPA when an API route returns an error. The API binds only to loopback. An exact HTTPS `APP_ORIGIN` sets Secure host-prefixed cookies, and `NODE_ENV=production` refuses HTTP origins. Give public response headers appropriate HTTPS, framing and content policies at the edge.

Keep `THIRD_PARTY_LICENSES.md` with the built frontend. The build generates those notices from the bundled dependencies. Preserve relevant package license and notice files for any server artifacts you redistribute.

The API uses the real socket address for account-attempt limits and ignores client forwarding headers. Behind one proxy, clients share that address's API budget. Apply trusted client-address and global request limits at the edge if exposing the service later. Trust only forwarding headers supplied by an explicitly controlled upstream, and continue shielding the loopback API. The API accepts uncompressed request bodies up to 100 KiB and returns safe parser errors. Configure matching proxy body, header and slow-request limits. The current process-local account and Copilot admission limits support the single-API topology. Plan shared rate control before adding replicas. The external dispatch counter is database-wide and remains gated.

## Environment reference

| Setting                                                                                   | Scope and expectation                                                                                                                 |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                            | Required on API and migration processes. Store role credentials securely. Set PostgreSQL transport options for the selected network.  |
| `APP_ORIGIN`                                                                              | Exact origin, without a trailing slash. Loopback HTTP is for development.                                                             |
| `API_PORT`                                                                                | Loopback API port, 43101 by default.                                                                                                  |
| `NODE_ENV`                                                                                | Use `production` for a real HTTPS environment.                                                                                        |
| `POSTGRES_PASSWORD`                                                                       | Dedicated local initialization or Compose only.                                                                                       |
| `AI_PROVIDER`                                                                             | `rules`, `disabled`, `mock` or `openai`. Use rules or disabled for ordinary local operation.                                          |
| `OPENAI_EXTERNAL_ENABLED`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_DAILY_REQUEST_LIMIT` | Server-only external provider settings. Keep disabled unless expressly authorized. See [ADR 007](../architecture/ADR-007-copilot.md). |
| `RELAVIX_RETENTION_DATABASE_URL`                                                          | Explicit verified connection for the operator-only prune command.                                                                     |
| `RELAVIX_INTEGRATION_DATABASE_URL`                                                        | Named isolated test target used by PostgreSQL HTTP checks.                                                                            |

Keep lint/test/build tooling and sample workspace provisioning away from a public runtime. Sample accounts are for a dedicated loopback sample database. Never import these accounts or their passphrase into a reachable environment.

## Operate

- Use a dedicated migration role and separately tested minimally privileged runtime role. Restrict activity and audit deletion to designated operators. Local tooling uses an isolated cluster role and does not prove this production grant model. Keep PostgreSQL off the public network and check connection count, storage and backups before enabling traffic.
- Confirm `/api/health` for liveness and `/api/ready` for connectivity. Readiness alone does not prove schema compatibility: run `npm run db:status` before traffic. Provide a service manager with stop time for Nest shutdown and connection disposal.
- Use safe error summaries and bounded operational logs. Redact credentials, cookies, tokens, note content and database connection URLs. Review same-origin policy, TLS, monitoring and incident ownership before release.
- Run [backup, migration and recovery](./DATABASE_RECOVERY.md) using the explicit target and a tested restore copy. For an application rollback, verify that the previous artifact supports the migrated schema and stop writes if it does not. Restore data only into a new verified database and make any production cutover a separate reviewed decision.
- Account recovery and verified email delivery are future features. Invitation links are copied manually and must be shared privately. The signup conflict can reveal whether an email is registered. Before offering an open public service, define signup access, abuse and recovery policy.

For ordinary authenticated business writes, a request already admitted while a session was valid can complete if membership still authorizes it. Revocation blocks subsequent requests. Copilot additionally verifies current session scope inside its approval transaction.
