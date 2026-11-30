import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startIntegrationApp, testDatabaseUrl } from './fixtures.js';

type WorkView = {
  id: string;
  title: string;
  version: number;
  archivedAt: string | null;
  status?: string;
  dueDate?: string | null;
  body?: string;
  authorId?: string;
  assigneeId: string | null;
  dealId?: string | null;
};

test(
  'scopes tasks and notes, preserves text and date semantics and rejects stale writes',
  { skip: !testDatabaseUrl, timeout: 90_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const owner = await signup('Work Owner');
    const foreign = await signup('Work Foreign');
    const member = await signup('Work Member');
    const root = `/organizations/${owner.organizationId}`;
    const actor = { cookie: owner.cookie };
    const other = { cookie: foreign.cookie };
    const recipient = { cookie: member.cookie };
    const { data: invite } = await request<{ token: string }>(
      'POST',
      `${root}/invitations`,
      201,
      {
        ...actor,
        body: { email: member.email, role: 'MEMBER' },
      },
    );
    await request('POST', '/invitations/accept', 200, {
      ...recipient,
      body: { token: invite.token },
    });
    const membership = await client.membership.findUniqueOrThrow({
      where: {
        organizationId_userId: {
          organizationId: owner.organizationId,
          userId: member.userId,
        },
      },
    });
    const { data: company } = await request<{ id: string }>(
      'POST',
      `${root}/companies`,
      201,
      {
        ...actor,
        body: { name: 'Synthetic related company' },
      },
    );
    const foreignMembership = await client.membership.findFirstOrThrow({
      where: { organizationId: foreign.organizationId },
    });
    for (const kind of ['tasks', 'notes'] as const) {
      const input =
        kind === 'tasks'
          ? {
              title: 'Synthetic task',
              status: 'OPEN',
              priority: 'HIGH',
              dueDate: '2028-02-29',
            }
          : {
              title: 'Synthetic note',
              body: '<script>alert("text")</script>\nCustomer meeting',
            };
      const path = `${root}/${kind}`;
      await request('GET', path, 401);
      await request('GET', path, 404, other);
      await request('POST', path, 404, {
        ...actor,
        body: { ...input, assigneeId: foreignMembership.id },
      });
      await request('POST', path, 400, {
        ...actor,
        body: { ...input, companyId: company.id, contactId: company.id },
      });
      const { data: created } = await request<WorkView>('POST', path, 201, {
        ...recipient,
        body: { ...input, companyId: company.id },
      });
      assert.equal(created.assigneeId, membership.id);
      assert.equal(created.version, 1);
      if (kind === 'tasks')
        assert.equal(created.dueDate?.slice(0, 10), '2028-02-29');
      else {
        assert.equal(created.body, input.body);
        assert.equal(created.authorId, member.userId);
      }
      const recordPath = `${path}/${created.id}`;
      await request('GET', recordPath, 404, other);
      await request('PATCH', recordPath, 404, {
        ...other,
        body: { version: 1, title: 'Denied' },
      });
      await request('DELETE', `${recordPath}?version=1`, 403, recipient);
      const { data: changed } = await request<WorkView>(
        'PATCH',
        recordPath,
        200,
        {
          ...recipient,
          body: { version: 1, title: 'Updated owned work' },
        },
      );
      await request('PATCH', recordPath, 409, {
        ...recipient,
        body: { version: 1, title: 'Stale' },
      });
      assert.equal(changed.version, 2);
      const { data: managerial } = await request<WorkView>('POST', path, 201, {
        ...actor,
        body: input,
      });
      await request('PATCH', `${path}/${managerial.id}`, 403, {
        ...recipient,
        body: { version: 1, title: 'Denied other work' },
      });
      await request(
        'DELETE',
        `${recordPath}?version=${changed.version}`,
        204,
        actor,
      );
      const { data: archived } = await request<WorkView>(
        'GET',
        recordPath,
        200,
        actor,
      );
      assert.ok(archived.archivedAt);
      const { data: restored } = await request<WorkView>(
        'POST',
        `${recordPath}/restore`,
        200,
        {
          ...actor,
          body: { version: archived.version },
        },
      );
      assert.equal(restored.archivedAt, null);
      if (kind === 'tasks') {
        const { data: completed } = await request<WorkView>(
          'PATCH',
          recordPath,
          200,
          {
            ...recipient,
            body: { version: restored.version, status: 'DONE' },
          },
        );
        assert.equal(completed.status, 'DONE');
      } else assert.equal(restored.body, input.body);
      const events = await client.salesActivity.findMany({
        where: { organizationId: owner.organizationId, entityId: created.id },
      });
      assert.ok(events.some(({ action }) => action === 'CREATED'));
      assert.ok(events.some(({ action }) => action === 'ARCHIVED'));
      assert.ok(events.some(({ action }) => action === 'RESTORED'));
      assert.ok(!JSON.stringify(events).includes('Customer meeting'));
    }
    await request('DELETE', `${root}/members/${membership.id}`, 204, actor);
    assert.equal(
      await client.task.count({
        where: {
          organizationId: owner.organizationId,
          assigneeId: membership.id,
        },
      }),
      0,
    );
    assert.equal(
      await client.note.count({
        where: {
          organizationId: owner.organizationId,
          assigneeId: membership.id,
        },
      }),
      0,
    );
    assert.ok(
      await client.note.count({
        where: {
          organizationId: owner.organizationId,
          authorId: member.userId,
          assigneeId: null,
        },
      }),
    );
    await request('GET', `${root}/notes`, 404, recipient);
  },
);
