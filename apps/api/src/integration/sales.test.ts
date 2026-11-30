import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startIntegrationApp, testDatabaseUrl } from './fixtures.js';

type Pipeline = {
  id: string;
  stages: { id: string; kind: string; name: string }[];
};
type DealView = {
  id: string;
  title: string;
  value: string;
  currency: string;
  version: number;
  stageId: string;
  status?: string;
  archivedAt: string | null;
};

test(
  'persists exact money and serializes versioned deal stage changes with activity',
  { skip: !testDatabaseUrl, timeout: 90_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const alpha = await signup('Sales Alpha');
    const beta = await signup('Sales Beta');
    const root = `/organizations/${alpha.organizationId}`;
    const foreignRoot = `/organizations/${beta.organizationId}`;
    const actor = { cookie: alpha.cookie };
    const other = { cookie: beta.cookie };
    const [first, duplicate] = await Promise.all([
      request<Pipeline>('GET', `${root}/pipeline`, 200, actor),
      request<Pipeline>('GET', `${root}/pipeline`, 200, actor),
    ]);
    assert.equal(first.data.id, duplicate.data.id);
    assert.equal(first.data.stages.length, 5);
    const open = first.data.stages.filter(({ kind }) => kind === 'OPEN');
    const won = first.data.stages.find(({ kind }) => kind === 'WON');
    const lost = first.data.stages.find(({ kind }) => kind === 'LOST');
    assert.ok(open[0] && open[1] && won && lost);
    const { data: foreignPipeline } = await request<Pipeline>(
      'GET',
      `${foreignRoot}/pipeline`,
      200,
      other,
    );
    const foreignStage = foreignPipeline.stages[0]?.id;
    assert.ok(foreignStage);
    await request('GET', `${root}/pipeline`, 404, other);
    await request('GET', `${root}/deals`, 401);
    await request('POST', `${root}/deals`, 404, {
      ...actor,
      body: {
        title: 'Denied',
        value: '1.00',
        currency: 'USD',
        stageId: foreignStage,
      },
    });
    await request('POST', `${root}/deals`, 400, {
      ...actor,
      body: {
        title: 'Invalid money',
        value: 0.1,
        currency: 'USD',
        stageId: open[0].id,
      },
    });
    await request('POST', `${root}/deals`, 400, {
      ...actor,
      body: {
        title: 'Invalid yen',
        value: '1.25',
        currency: 'JPY',
        stageId: open[0].id,
      },
    });
    const { data: created } = await request<DealView>(
      'POST',
      `${root}/deals`,
      201,
      {
        ...actor,
        body: {
          title: 'Synthetic exact value',
          value: '999999999999.99',
          currency: 'USD',
          stageId: open[0].id,
          expectedCloseDate: '2028-02-29',
        },
      },
    );
    assert.equal(created.value, '999999999999.99');
    assert.equal(created.version, 1);
    const path = `${root}/deals/${created.id}`;
    await request('GET', path, 404, other);
    await request('PATCH', path, 404, {
      ...other,
      body: { version: 1, title: 'Denied' },
    });
    await request('POST', `${path}/stage`, 404, {
      ...actor,
      body: { stageId: foreignStage, version: 1 },
    });
    const changes = await Promise.all([
      request<DealView>('POST', `${path}/stage`, [200, 409], {
        ...actor,
        body: { stageId: open[1].id, version: 1 },
      }),
      request<DealView>('POST', `${path}/stage`, [200, 409], {
        ...actor,
        body: { stageId: won.id, version: 1 },
      }),
    ]);
    assert.deepEqual(changes.map(({ status }) => status).sort(), [200, 409]);
    const current = changes.find(({ status }) => status === 200)?.data;
    assert.ok(current);
    assert.equal(current.version, 2);
    assert.equal(
      await client.salesActivity.count({
        where: {
          organizationId: alpha.organizationId,
          entityId: created.id,
          action: 'STAGE_CHANGED',
        },
      }),
      1,
    );
    const { data: refreshed } = await request<DealView>(
      'GET',
      path,
      200,
      actor,
    );
    assert.equal(refreshed.stageId, current.stageId);
    assert.equal(refreshed.value, '999999999999.99');
    const { data: closed } =
      current.stageId === won.id
        ? { data: current }
        : await request<DealView>('POST', `${path}/stage`, 200, {
            ...actor,
            body: { stageId: won.id, version: current.version },
          });
    await request('POST', `${path}/stage`, 409, {
      ...actor,
      body: { stageId: lost.id, version: closed.version },
    });
    const { data: reopened } = await request<DealView>(
      'POST',
      `${path}/stage`,
      200,
      {
        ...actor,
        body: { stageId: open[0].id, version: closed.version },
      },
    );
    await request('DELETE', `${path}?version=1`, 409, actor);
    await request('DELETE', `${path}?version=${reopened.version}`, 204, actor);
    const { data: archived } = await request<DealView>('GET', path, 200, actor);
    assert.ok(archived.archivedAt);
    await request('PATCH', path, 409, {
      ...actor,
      body: { version: archived.version, title: 'Denied archived edit' },
    });
    const { data: restored } = await request<DealView>(
      'POST',
      `${path}/restore`,
      200,
      {
        ...actor,
        body: { version: archived.version },
      },
    );
    assert.equal(restored.archivedAt, null);
    assert.equal(restored.value, '999999999999.99');
  },
);
