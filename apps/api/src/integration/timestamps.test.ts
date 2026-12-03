import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startIntegrationApp, testDatabaseUrl } from './fixtures.js';

test(
  'preserves absolute PostgreSQL instants through Prisma in the application pool',
  { skip: !testDatabaseUrl },
  async (context) => {
    const { client, signup } = await startIntegrationApp(context);
    const account = await signup('Timestamp');
    const [settings] = await client.$queryRaw<{ zone: string }[]>`
      SELECT current_setting('TimeZone') AS zone
    `;
    assert.equal(settings?.zone, 'UTC');
    const createdAt = new Date('2028-02-29T21:48:12.345Z');
    const company = await client.company.create({
      data: {
        name: 'Synthetic timestamp fixture',
        organizationId: account.organizationId,
        createdAt,
      },
    });
    const [stored] = await client.$queryRaw<{ instant: string }[]>`
      SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS instant
      FROM companies WHERE organization_id = ${account.organizationId}::uuid AND id = ${company.id}::uuid
    `;
    assert.equal(stored?.instant, createdAt.toISOString());
    const loaded = await client.company.findUniqueOrThrow({
      where: { id: company.id },
    });
    assert.equal(loaded.createdAt.toISOString(), createdAt.toISOString());
  },
);
