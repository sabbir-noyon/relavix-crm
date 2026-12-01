import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startIntegrationApp, testDatabaseUrl } from './fixtures.js';

test(
  'rejects restoring a deal whose contact company changed while archived',
  { skip: !testDatabaseUrl, timeout: 60_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const account = await signup('Restore consistency');
    const root = `/organizations/${account.organizationId}`;
    const actor = { cookie: account.cookie };
    const { data: pipeline } = await request<{ stages: { id: string }[] }>(
      'GET',
      `${root}/pipeline`,
      200,
      actor,
    );
    const stageId = pipeline.stages[0]?.id;
    assert.ok(stageId);
    const createCompany = (name: string) =>
      request<{ id: string }>('POST', `${root}/companies`, 201, {
        ...actor,
        body: { name },
      });
    const first = (await createCompany('Synthetic original company')).data;
    const second = (await createCompany('Synthetic next company')).data;
    const contact = (
      await request<{ id: string }>('POST', `${root}/contacts`, 201, {
        ...actor,
        body: { name: 'Synthetic contact', companyId: first.id },
      })
    ).data;
    const deal = (
      await request<{ id: string; version: number }>(
        'POST',
        `${root}/deals`,
        201,
        {
          ...actor,
          body: {
            title: 'Synthetic restore deal',
            value: '10.00',
            currency: 'USD',
            stageId,
            companyId: first.id,
            contactId: contact.id,
          },
        },
      )
    ).data;
    const path = `${root}/deals/${deal.id}`;
    await request('DELETE', `${path}?version=${deal.version}`, 204, actor);
    const archived = (
      await request<{ version: number }>('GET', path, 200, actor)
    ).data;
    await request('PATCH', `${root}/contacts/${contact.id}`, 200, {
      ...actor,
      body: { companyId: second.id },
    });
    await request('POST', `${path}/restore`, 409, {
      ...actor,
      body: { version: archived.version },
    });
    const unchanged = await client.deal.findUniqueOrThrow({
      where: { id: deal.id },
    });
    assert.ok(unchanged.archivedAt);
    assert.equal(unchanged.version, archived.version);
    assert.equal(
      await client.salesActivity.count({
        where: { entityId: deal.id, action: 'RESTORED' },
      }),
      0,
    );
    await request('PATCH', `${root}/contacts/${contact.id}`, 200, {
      ...actor,
      body: { companyId: first.id },
    });
    await request('POST', `${path}/restore`, 200, {
      ...actor,
      body: { version: archived.version },
    });
  },
);
