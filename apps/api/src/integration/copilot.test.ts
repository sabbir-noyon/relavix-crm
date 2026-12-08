import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { password, startIntegrationApp, testDatabaseUrl } from './fixtures.js';

const integration = { skip: !testDatabaseUrl, timeout: 90_000 };
const note = [
  'The account team confirmed the revised delivery plan.',
  'Action: Send the revised quote by 2028-02-29.',
  'Action: Call the warehouse tomorrow.',
].join('\n');

type Review = {
  draftId: string;
  summary: string;
  tasks: {
    title: string;
    dueDate: string | null;
    datePhrase: string | null;
  }[];
};
type Receipt = { created: { kind: 'tasks' | 'notes'; id: string }[] };

async function startCopilotApp(
  context: TestContext,
  provider: 'rules' | 'disabled' | 'openai' = 'rules',
) {
  const previousProvider = process.env.AI_PROVIDER;
  const previousExternal = process.env.OPENAI_EXTERNAL_ENABLED;
  process.env.AI_PROVIDER = provider;
  process.env.OPENAI_EXTERNAL_ENABLED = 'false';
  try {
    return await startIntegrationApp(context);
  } finally {
    if (previousProvider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = previousProvider;
    if (previousExternal === undefined)
      delete process.env.OPENAI_EXTERNAL_ENABLED;
    else process.env.OPENAI_EXTERNAL_ENABLED = previousExternal;
  }
}

function task(index: number, title: string, assigneeId?: string) {
  return {
    index,
    title,
    description: 'Edited after reviewing the fictional meeting.',
    priority: 'HIGH',
    dueDate: '2028-02-29',
    ...(assigneeId === undefined ? {} : { assigneeId }),
  };
}

test(
  'scopes previews and approval to the authorized tenant, and saves only explicit selections once',
  integration,
  async (context) => {
    const { request, signup, client } = await startCopilotApp(context);
    const alpha = await signup('Copilot Alpha');
    const beta = await signup('Copilot Beta');
    const actor = { cookie: alpha.cookie };
    const outsider = { cookie: beta.cookie };
    const root = `/organizations/${alpha.organizationId}`;
    const foreignRoot = `/organizations/${beta.organizationId}`;
    const feature = `${root}/copilot`;
    const foreignFeature = `${foreignRoot}/copilot`;
    const { data: foreignCompany } = await request<{ id: string }>(
      'POST',
      `${foreignRoot}/companies`,
      201,
      { ...outsider, body: { name: 'Fictional foreign company' } },
    );
    const { data: company } = await request<{ id: string }>(
      'POST',
      `${root}/companies`,
      201,
      { ...actor, body: { name: 'Fictional local company' } },
    );
    const { data: status } = await request('GET', feature, 200, actor);
    assert.deepEqual(status, {
      provider: 'rules',
      available: true,
      maxInputLength: 6000,
    });
    await request('GET', feature, 401);
    await request('GET', feature, 404, outsider);
    await request('POST', `${feature}/process`, 404, {
      ...outsider,
      body: { note },
    });
    await request('POST', `${feature}/process`, 403, {
      ...actor,
      body: { note },
      marker: null,
    });
    await request('POST', `${feature}/process`, 404, {
      ...actor,
      body: { note, related: { companyId: foreignCompany.id } },
    });
    const { data: review, headers } = await request<Review>(
      'POST',
      `${feature}/process`,
      201,
      {
        ...actor,
        body: { note, related: { companyId: company.id } },
      },
    );
    assert.equal(headers.get('cache-control'), 'no-store');
    assert.match(review.summary, /confirmed the revised delivery plan/);
    assert.deepEqual(
      review.tasks.map(({ title, dueDate, datePhrase }) => [
        title,
        dueDate,
        datePhrase,
      ]),
      [
        ['Send the revised quote', '2028-02-29', 'by 2028-02-29'],
        ['Call the warehouse', null, 'tomorrow'],
      ],
    );
    assert.equal(
      await client.task.count({
        where: { organizationId: alpha.organizationId },
      }),
      0,
    );
    assert.equal(
      await client.note.count({
        where: { organizationId: alpha.organizationId },
      }),
      0,
    );
    assert.equal(
      await client.salesActivity.count({
        where: { organizationId: alpha.organizationId },
      }),
      0,
    );
    const draft = await client.copilotDraft.findUniqueOrThrow({
      where: { id: review.draftId },
    });
    assert.equal(draft.status, 'READY');
    assert.equal(draft.taskCount, 2);
    assert.ok(!JSON.stringify(draft).includes('revised'));

    const approvedTask = task(1, 'Confirm the fictional collection slot');
    const body = {
      approvalKey: randomUUID(),
      tasks: [approvedTask],
      note: { body: 'Reviewed meeting summary.' },
    };
    const endpoint = `${feature}/${review.draftId}/approve`;
    await request('POST', endpoint, 404, { ...outsider, body });
    await request('POST', `${foreignFeature}/${review.draftId}/approve`, 404, {
      ...outsider,
      body,
    });
    await request('POST', endpoint, 400, {
      ...actor,
      body: { ...body, tasks: [{ ...approvedTask, dueDate: '2027-02-29' }] },
    });
    await request('POST', endpoint, 409, {
      ...actor,
      body: { ...body, tasks: [task(2, 'Unknown selection')] },
    });
    const [first, repeated] = await Promise.all([
      request<Receipt>('POST', endpoint, 200, { ...actor, body }),
      request<Receipt>('POST', endpoint, 200, { ...actor, body }),
    ]);
    assert.deepEqual(first.data, repeated.data);
    assert.deepEqual(
      first.data.created.map(({ kind }) => kind),
      ['tasks', 'notes'],
    );
    await request('POST', endpoint, 409, {
      ...actor,
      body: { ...body, approvalKey: randomUUID() },
    });

    const saved = await client.task.findMany({
      where: { organizationId: alpha.organizationId },
    });
    assert.equal(saved.length, 1);
    assert.equal(saved[0]?.id, first.data.created[0]?.id);
    assert.equal(saved[0]?.title, approvedTask.title);
    assert.equal(saved[0]?.priority, approvedTask.priority);
    assert.equal(
      saved[0]?.dueDate?.toISOString().slice(0, 10),
      approvedTask.dueDate,
    );
    assert.equal(saved[0]?.companyId, company.id);
    const savedNotes = await client.note.findMany({
      where: { organizationId: alpha.organizationId },
    });
    assert.equal(savedNotes.length, 1);
    assert.equal(savedNotes[0]?.id, first.data.created[1]?.id);
    assert.equal(savedNotes[0]?.body, body.note.body);
    assert.equal(savedNotes[0]?.authorId, alpha.userId);
    assert.equal(savedNotes[0]?.companyId, company.id);
    const actions = await client.salesActivity.findMany({
      where: { organizationId: alpha.organizationId },
    });
    assert.equal(actions.length, 2);
    assert.deepEqual(
      new Set(
        actions.map(({ entityId, entityType, action, actorId }) =>
          [entityId, entityType, action, actorId].join('/'),
        ),
      ),
      new Set([
        `${saved[0]?.id}/TASK/CREATED/${alpha.userId}`,
        `${savedNotes[0]?.id}/NOTE/CREATED/${alpha.userId}`,
      ]),
    );
    assert.ok(!JSON.stringify(actions).includes(body.note.body));
    assert.equal(
      await client.task.count({
        where: { organizationId: beta.organizationId },
      }),
      0,
    );
  },
);

test(
  'rolls back partial approval and related activity, revalidates archived links, and closes dismissed reviews',
  integration,
  async (context) => {
    const { request, signup, client } = await startCopilotApp(context);
    const owner = await signup('Copilot Rollback');
    const unrelated = await signup('Copilot Unrelated');
    const actor = { cookie: owner.cookie };
    const root = `/organizations/${owner.organizationId}`;
    const feature = `${root}/copilot`;
    const where = { organizationId: owner.organizationId };
    const membership = await client.membership.findFirstOrThrow({
      where: { organizationId: unrelated.organizationId },
    });
    const { data: company } = await request<{ id: string; version: number }>(
      'POST',
      `${root}/companies`,
      201,
      { ...actor, body: { name: 'Fictional archive candidate' } },
    );
    const linked = { note, related: { companyId: company.id } };
    const { data: review } = await request<Review>(
      'POST',
      `${feature}/process`,
      201,
      {
        ...actor,
        body: linked,
      },
    );
    const path = `${feature}/${review.draftId}/approve`;
    const selected = task(0, 'Save this after correction');
    const body = { approvalKey: randomUUID(), tasks: [selected] };
    await request('POST', path, 404, {
      ...actor,
      body: {
        ...body,
        tasks: [selected, task(1, 'Denied foreign assignee', membership.id)],
      },
    });
    assert.equal(await client.task.count({ where }), 0);
    assert.equal(await client.salesActivity.count({ where }), 0);
    const draft = await client.copilotDraft.findUniqueOrThrow({
      where: { id: review.draftId },
    });
    assert.equal(draft.status, 'READY');
    assert.equal(draft.approvalKey, null);

    await request('DELETE', `${root}/companies/${company.id}`, 204, actor);
    await request('POST', `${feature}/process`, 404, {
      ...actor,
      body: linked,
    });
    await request('POST', path, 404, { ...actor, body });
    assert.equal(await client.task.count({ where }), 0);
    assert.equal(await client.salesActivity.count({ where }), 0);
    await request(
      'POST',
      `${root}/companies/${company.id}/restore`,
      200,
      actor,
    );
    await request('POST', path, 200, { ...actor, body });
    assert.equal(await client.task.count({ where }), 1);
    assert.equal(await client.salesActivity.count({ where }), 1);

    const { data: dismissed } = await request<Review>(
      'POST',
      `${feature}/process`,
      201,
      {
        ...actor,
        body: { note },
      },
    );
    const dismissPath = `${feature}/${dismissed.draftId}`;
    await request('POST', `${dismissPath}/dismiss`, 204, actor);
    await request('POST', `${dismissPath}/dismiss`, 204, actor);
    await request('POST', `${dismissPath}/approve`, 409, { ...actor, body });
    assert.equal(await client.task.count({ where }), 1);
    assert.equal(await client.salesActivity.count({ where }), 1);
  },
);

test(
  'preserves Member assignment rules and invalidates drafts on switching, logout and removal',
  integration,
  async (context) => {
    const { request, signup, client } = await startCopilotApp(context);
    const owner = await signup('Copilot Team Owner');
    const member = await signup('Copilot Team Member');
    const actor = { cookie: owner.cookie };
    const recipient = { cookie: member.cookie };
    const root = `/organizations/${owner.organizationId}`;
    const feature = `${root}/copilot`;
    const membership = await client.membership.findFirstOrThrow({
      where: { organizationId: owner.organizationId, userId: owner.userId },
    });
    const { data: invite } = await request<{ token: string }>(
      'POST',
      `${root}/invitations`,
      201,
      { ...actor, body: { email: member.email, role: 'MEMBER' } },
    );
    await request('POST', '/invitations/accept', 200, {
      ...recipient,
      body: { token: invite.token },
    });
    const membershipId = (
      await client.membership.findFirstOrThrow({
        where: { organizationId: owner.organizationId, userId: member.userId },
      })
    ).id;
    const { data: review } = await request<Review>(
      'POST',
      `${feature}/process`,
      201,
      {
        ...recipient,
        body: { note },
      },
    );
    const path = `${feature}/${review.draftId}/approve`;
    const body = {
      approvalKey: randomUUID(),
      tasks: [task(0, 'Reviewed member follow-up')],
    };
    await request('POST', path, 404, { ...actor, body });
    await request('POST', path, 403, {
      ...recipient,
      body: { ...body, tasks: [task(0, 'Denied assignment', membership.id)] },
    });
    const { data: receipt } = await request<Receipt>('POST', path, 200, {
      ...recipient,
      body,
    });
    const savedId = receipt.created[0]?.id;
    assert.ok(savedId);
    const saved = await client.task.findUniqueOrThrow({
      where: { id: savedId },
    });
    assert.equal(saved.assigneeId, membershipId);

    const { data: beforeSwitch } = await request<Review>(
      'POST',
      `${feature}/process`,
      201,
      {
        ...recipient,
        body: { note },
      },
    );
    await request('POST', '/auth/active-organization', 200, {
      ...recipient,
      body: { organizationId: member.organizationId },
    });
    await request('POST', `${feature}/${beforeSwitch.draftId}/approve`, 404, {
      ...recipient,
      body,
    });
    await request('POST', '/auth/active-organization', 200, {
      ...recipient,
      body: { organizationId: owner.organizationId },
    });
    await request('POST', `${feature}/${beforeSwitch.draftId}/approve`, 404, {
      ...recipient,
      body,
    });
    const { data: beforeLogout } = await request<Review>(
      'POST',
      `${feature}/process`,
      201,
      {
        ...recipient,
        body: { note },
      },
    );
    await request('POST', '/auth/logout', 204, recipient);
    await request('POST', `${feature}/${beforeLogout.draftId}/approve`, 401, {
      ...recipient,
      body,
    });
    assert.equal(
      await client.copilotDraft.findUnique({
        where: { id: beforeLogout.draftId },
      }),
      null,
    );

    const login = await request('POST', '/auth/login', 200, {
      body: { email: member.email, password },
    });
    const cookie = login.headers.get('set-cookie')?.split(';', 1)[0];
    assert.ok(cookie);
    const { data: beforeRemoval } = await request<Review>(
      'POST',
      `${feature}/process`,
      201,
      { cookie, body: { note } },
    );
    await request('DELETE', `${root}/members/${membershipId}`, 204, actor);
    await request('POST', `${feature}/${beforeRemoval.draftId}/approve`, 404, {
      cookie,
      body,
    });
    assert.equal(
      await client.copilotDraft.findUnique({
        where: { id: beforeRemoval.draftId },
      }),
      null,
    );
    assert.equal(
      await client.task.count({
        where: { organizationId: owner.organizationId },
      }),
      1,
    );
  },
);

test(
  'disabled and activation-gated modes remain unavailable without creating drafts',
  integration,
  async (context) => {
    for (const mode of ['disabled', 'openai'] as const) {
      const { request, signup, client } = await startCopilotApp(context, mode);
      const owner = await signup(`Copilot ${mode}`);
      const feature = `/organizations/${owner.organizationId}/copilot`;
      const actor = { cookie: owner.cookie };
      const { data: status } = await request('GET', feature, 200, actor);
      assert.deepEqual(status, {
        provider: mode,
        available: false,
        maxInputLength: 6000,
      });
      await request('POST', `${feature}/process`, 503, {
        ...actor,
        body: { note },
      });
      assert.equal(
        await client.copilotDraft.count({
          where: { organizationId: owner.organizationId },
        }),
        0,
      );
    }
  },
);

test(
  'bounds simultaneous and repeated processing requests before a second draft is reserved',
  integration,
  async (context) => {
    const { request, signup, client } = await startCopilotApp(context);
    const owner = await signup('Copilot Admission');
    const path = `/organizations/${owner.organizationId}/copilot/process`;
    const options = { cookie: owner.cookie, body: { note } };
    const heldRequests = await client.$transaction(
      async (db) => {
        // Hold the tenant row so the admitted request cannot finish before
        // the distinct request reaches the per-user concurrency limit.
        await db.$queryRaw`
          SELECT id FROM organizations WHERE id = ${owner.organizationId}::uuid FOR UPDATE
        `;
        const pending = [
          request('POST', path, [201, 429], options),
          request('POST', path, [201, 429], options),
        ];
        const first = await Promise.race(pending);
        assert.equal(first.status, 429);
        return pending;
      },
      { timeout: 17_000 },
    );
    const results = await Promise.all(heldRequests);
    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 429]);
    for (let count = 1; count < 8; count += 1)
      await request('POST', path, 201, options);
    await request('POST', path, 429, options);
    assert.equal(
      await client.copilotDraft.count({
        where: { organizationId: owner.organizationId },
      }),
      8,
    );
  },
);
