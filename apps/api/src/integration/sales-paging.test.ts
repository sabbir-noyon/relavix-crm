import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startIntegrationApp, testDatabaseUrl } from './fixtures.js';

test(
  'pages deals, tasks and notes within their tenant and current filters',
  { skip: !testDatabaseUrl, timeout: 90_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const alpha = await signup('Sales Paging Alpha');
    const beta = await signup('Sales Paging Beta');
    const root = `/organizations/${alpha.organizationId}`;
    const foreignRoot = `/organizations/${beta.organizationId}`;
    const actor = { cookie: alpha.cookie };
    const other = { cookie: beta.cookie };
    const { data: pipeline } = await request<{ stages: { id: string }[] }>(
      'GET',
      `${root}/pipeline`,
      200,
      actor,
    );
    const stageId = pipeline.stages[0]?.id;
    assert.ok(stageId);
    const timestamp = new Date('2026-01-02T03:04:05Z');
    await client.deal.createMany({
      data: Array.from({ length: 52 }, () => ({
        organizationId: alpha.organizationId,
        title: 'Synthetic paging deal',
        stageId,
        value: '12.34',
        currency: 'USD',
        createdAt: timestamp,
      })),
    });
    await client.task.createMany({
      data: Array.from({ length: 52 }, () => ({
        organizationId: alpha.organizationId,
        title: 'Synthetic paging task',
        createdAt: timestamp,
      })),
    });
    await client.note.createMany({
      data: Array.from({ length: 52 }, () => ({
        organizationId: alpha.organizationId,
        title: 'Synthetic paging note',
        body: 'Synthetic body',
        authorId: alpha.userId,
        createdAt: timestamp,
      })),
    });
    for (const kind of ['deals', 'tasks', 'notes']) {
      const path = `${root}/${kind}`;
      const { data: first } = await request<{ id: string }[]>(
        'GET',
        path,
        200,
        actor,
      );
      assert.equal(first.length, 50);
      const last = first.at(-1)?.id;
      assert.ok(last);
      const { data: second } = await request<{ id: string }[]>(
        'GET',
        `${path}?after=${last}`,
        200,
        actor,
      );
      assert.equal(second.length, 2);
      assert.equal(new Set([...first, ...second].map(({ id }) => id)).size, 52);
      await request('GET', `${foreignRoot}/${kind}?after=${last}`, 404, other);
      await request('GET', `${path}?after=invalid`, 400, actor);
      const { data: none } = await request<unknown[]>(
        'GET',
        `${foreignRoot}/${kind}?q=Synthetic`,
        200,
        other,
      );
      assert.equal(none.length, 0);
      const { data: literal } = await request<unknown[]>(
        'GET',
        `${path}?q=%25`,
        200,
        actor,
      );
      assert.equal(literal.length, 0);
    }
  },
);
