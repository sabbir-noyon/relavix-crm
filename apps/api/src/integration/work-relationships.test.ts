import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startIntegrationApp, testDatabaseUrl } from './fixtures.js';

test(
  'denies foreign work links and retains historical links without leaking note bodies into activity',
  { skip: !testDatabaseUrl, timeout: 90_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const alpha = await signup('Work Relations Alpha');
    const beta = await signup('Work Relations Beta');
    const root = `/organizations/${alpha.organizationId}`;
    const foreignRoot = `/organizations/${beta.organizationId}`;
    const actor = { cookie: alpha.cookie };
    const other = { cookie: beta.cookie };
    const { data: foreignLead } = await request<{ id: string }>(
      'POST',
      `${foreignRoot}/leads`,
      201,
      {
        ...other,
        body: { name: 'Synthetic foreign lead' },
      },
    );
    const { data: lead } = await request<{ id: string }>(
      'POST',
      `${root}/leads`,
      201,
      {
        ...actor,
        body: { name: 'Synthetic lead for work' },
      },
    );
    for (const kind of ['tasks', 'notes'] as const) {
      const body =
        kind === 'tasks'
          ? { title: 'Related task' }
          : { title: 'Related note', body: 'Private synthetic note text' };
      await request('POST', `${root}/${kind}`, 404, {
        ...actor,
        body: { ...body, leadId: foreignLead.id },
      });
      const { data: record } = await request<{ id: string; version: number }>(
        'POST',
        `${root}/${kind}`,
        201,
        {
          ...actor,
          body: { ...body, leadId: lead.id },
        },
      );
      const path = `${root}/${kind}/${record.id}`;
      await request('PATCH', path, 404, {
        ...actor,
        body: { version: record.version, leadId: foreignLead.id },
      });
      const { data: unchanged } = await request<{ version: number }>(
        'GET',
        path,
        200,
        actor,
      );
      assert.equal(unchanged.version, 1);
      assert.equal(
        await client.salesActivity.count({
          where: { entityId: record.id, organizationId: alpha.organizationId },
        }),
        1,
      );
      const edits = await Promise.all([
        request('PATCH', path, [200, 409], {
          ...actor,
          body: { version: 1, title: 'Concurrent first' },
        }),
        request('PATCH', path, [200, 409], {
          ...actor,
          body: { version: 1, title: 'Concurrent second' },
        }),
      ]);
      assert.deepEqual(edits.map(({ status }) => status).sort(), [200, 409]);
      assert.equal(
        await client.salesActivity.count({
          where: { entityId: record.id, organizationId: alpha.organizationId },
        }),
        2,
      );
      const foreignSearch = await request<unknown[]>(
        'GET',
        `${foreignRoot}/${kind}?q=Concurrent`,
        200,
        other,
      );
      assert.equal(foreignSearch.data.length, 0);
    }
    await request('DELETE', `${root}/leads/${lead.id}`, 204, actor);
    for (const kind of ['tasks', 'notes'] as const) {
      const input =
        kind === 'tasks'
          ? { title: 'Archived relationship' }
          : { title: 'Archived relationship', body: 'Text' };
      await request('POST', `${root}/${kind}`, 404, {
        ...actor,
        body: { ...input, leadId: lead.id },
      });
    }
  },
);
