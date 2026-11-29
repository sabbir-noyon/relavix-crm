import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { startIntegrationApp, testDatabaseUrl } from './fixtures.js';

type RecordList = { id: string }[];

test(
  'pages each customer list deterministically and rejects out-of-scope cursors',
  { skip: !testDatabaseUrl, timeout: 60_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const alpha = await signup('Customer Pages Alpha');
    const beta = await signup('Customer Pages Beta');
    const alphaActor = { cookie: alpha.cookie };
    const tiedTime = new Date(Date.now() - 5000);
    const seed = Array.from({ length: 52 }, (_, index) => ({
      organizationId: alpha.organizationId,
      name: `Synthetic customer page ${index + 1}`,
      createdAt: tiedTime,
    }));
    const foreignSeed = {
      organizationId: beta.organizationId,
      name: 'Synthetic customer page foreign',
      createdAt: tiedTime,
    };
    const [companies, contacts, leads] = await Promise.all([
      client.company.createManyAndReturn({ data: seed, select: { id: true } }),
      client.contact.createManyAndReturn({ data: seed, select: { id: true } }),
      client.lead.createManyAndReturn({ data: seed, select: { id: true } }),
    ]);
    const [foreignCompany, foreignContact, foreignLead] = await Promise.all([
      client.company.create({ data: foreignSeed, select: { id: true } }),
      client.contact.create({ data: foreignSeed, select: { id: true } }),
      client.lead.create({ data: foreignSeed, select: { id: true } }),
    ]);
    const nonMatchingLead = await client.lead.create({
      data: {
        organizationId: alpha.organizationId,
        name: 'Synthetic excluded customer',
        createdAt: tiedTime,
        status: 'LOST',
      },
      select: { id: true },
    });

    for (const [resource, rows, foreignId, filters] of [
      ['companies', companies, foreignCompany.id, ''],
      ['contacts', contacts, foreignContact.id, ''],
      ['leads', leads, foreignLead.id, '&status=NEW'],
    ] as const) {
      const path = `/organizations/${alpha.organizationId}/${resource}?q=customer+page${filters}`;
      const expected = rows
        .map(({ id }) => id)
        .sort()
        .reverse();
      const { data: first } = await request<RecordList>(
        'GET',
        path,
        200,
        alphaActor,
      );
      assert.deepEqual(
        first.map(({ id }) => id),
        expected.slice(0, 50),
      );
      const cursor = first.at(-1)?.id;
      assert.ok(cursor);
      const { data: second } = await request<RecordList>(
        'GET',
        `${path}&after=${cursor}`,
        200,
        alphaActor,
      );
      assert.deepEqual(
        second.map(({ id }) => id),
        expected.slice(50),
      );
      const last = second.at(-1)?.id;
      assert.ok(last);
      const { data: next } = await request<RecordList>(
        'GET',
        `${path}&after=${last}`,
        200,
        alphaActor,
      );
      assert.deepEqual(next, []);
      await request('GET', `${path}&after=${foreignId}`, 404, alphaActor);
      await request('GET', `${path}&after=${randomUUID()}`, 404, alphaActor);
      await request('GET', `${path}&after=invalid`, 400, alphaActor);
    }

    const filtered = `/organizations/${alpha.organizationId}/leads?status=NEW&after=${nonMatchingLead.id}`;
    await request('GET', filtered, 404, alphaActor);
  },
);
