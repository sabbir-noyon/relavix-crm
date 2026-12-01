import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  startIntegrationApp,
  syntheticEmail,
  testDatabaseUrl,
} from './fixtures.js';

type Row = {
  id: string;
  actor: { id: string; displayName: string };
  entityId: string;
  entityType: string;
  action: string;
  createdAt: string;
};
type Activity = Row & {
  fromStage: { id: string; name: string } | null;
  toStage: { id: string; name: string } | null;
};
type Audit = Row & {
  previousRole: string | null;
  newRole: string | null;
  clearedAssignments: number | null;
};
type Page<T> = { items: T[]; nextCursor: string | null };
type RecordView = { id: string; version: number };

function organization(id: string) {
  return `/organizations/${id}`;
}

function cursor(value: string) {
  return encodeURIComponent(value);
}

test(
  'returns stable mixed-source activity pages with scoped record filters and retained attribution',
  { skip: !testDatabaseUrl, timeout: 90_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const owner = await signup('Activity Owner');
    const outsider = await signup('Activity Outsider');
    const member = await signup('Activity Member');
    const root = organization(owner.organizationId);
    const foreignRoot = organization(outsider.organizationId);
    const ownerActor = { cookie: owner.cookie };
    const outsiderActor = { cookie: outsider.cookie };
    const memberActor = { cookie: member.cookie };
    const activity = `${root}/activity`;
    const { data: invite } = await request<{ token: string }>(
      'POST',
      `${root}/invitations`,
      201,
      {
        ...ownerActor,
        body: { email: member.email, role: 'MEMBER' },
      },
    );
    await request('POST', '/invitations/accept', 200, {
      ...memberActor,
      body: { token: invite.token },
    });
    const { data: lead } = await request<RecordView>(
      'POST',
      `${root}/leads`,
      201,
      {
        ...memberActor,
        body: {
          name: 'Synthetic activity lead',
          notes: 'Synthetic private lead contents',
        },
      },
    );
    const { data: note } = await request<RecordView>(
      'POST',
      `${root}/notes`,
      201,
      {
        ...memberActor,
        body: {
          title: 'Synthetic note title',
          body: 'Synthetic private note body',
          leadId: lead.id,
        },
      },
    );
    const { data: foreignLead } = await request<RecordView>(
      'POST',
      `${foreignRoot}/leads`,
      201,
      {
        ...outsiderActor,
        body: { name: 'Foreign history fixture' },
      },
    );
    await request('POST', `${foreignRoot}/companies`, 201, {
      ...outsiderActor,
      body: { name: 'Second foreign history fixture' },
    });
    const { data: pipeline } = await request<{
      stages: { id: string; name: string }[];
    }>('GET', `${root}/pipeline`, 200, ownerActor);
    const [firstStage, nextStage] = pipeline.stages;
    assert.ok(firstStage && nextStage);
    const { data: deal } = await request<RecordView>(
      'POST',
      `${root}/deals`,
      201,
      {
        ...ownerActor,
        body: {
          title: 'Synthetic activity deal',
          value: '120.50',
          currency: 'USD',
          stageId: firstStage.id,
        },
      },
    );
    await request('POST', `${root}/deals/${deal.id}/stage`, 200, {
      ...ownerActor,
      body: { version: deal.version, stageId: nextStage.id },
    });
    await request('POST', `${root}/deals/${deal.id}/stage`, 409, {
      ...ownerActor,
      body: { version: deal.version, stageId: firstStage.id },
    });
    await request('DELETE', `${root}/leads/${lead.id}`, 204, ownerActor);

    // Force a same-millisecond tie across both sources for keyset verification.
    const tied = new Date('2028-02-29T00:00:00.000Z');
    const scope = { organizationId: owner.organizationId };
    await client.$transaction(async (db) => {
      await db.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
      await db.customerActivity.updateMany({
        where: scope,
        data: { createdAt: tied },
      });
      await db.salesActivity.updateMany({
        where: scope,
        data: { createdAt: tied },
      });
    });
    const range = 'from=2028-02-29&to=2028-03-01';
    const { data: full, headers } = await request<Page<Activity>>(
      'GET',
      `${activity}?${range}`,
      200,
      memberActor,
    );
    assert.equal(headers.get('cache-control'), 'no-store');
    assert.equal(full.items.length, 5);
    assert.ok(
      full.items.every(({ createdAt }) => createdAt === tied.toISOString()),
    );
    assert.equal(full.nextCursor, null);
    const seen: string[] = [];
    let after: string | null = null;
    for (let index = 0; index < full.items.length; index += 1) {
      const suffix: string = after ? `&after=${cursor(after)}` : '';
      const page: Page<Activity> = (
        await request<Page<Activity>>(
          'GET',
          `${activity}?${range}&limit=1${suffix}`,
          200,
          memberActor,
        )
      ).data;
      assert.equal(page.items.length, 1);
      seen.push(page.items[0]!.id);
      after = page.nextCursor;
      assert.equal(after === null, index === full.items.length - 1);
    }
    assert.equal(new Set(seen).size, full.items.length);
    assert.deepEqual(
      seen,
      full.items.map(({ id }) => id),
    );
    const transitions = full.items.filter(
      ({ action }) => action === 'STAGE_CHANGED',
    );
    assert.equal(transitions.length, 1);
    assert.equal(transitions[0]?.entityId, deal.id);
    assert.deepEqual(transitions[0]?.fromStage, {
      id: firstStage.id,
      name: firstStage.name,
    });
    assert.deepEqual(transitions[0]?.toStage, {
      id: nextStage.id,
      name: nextStage.name,
    });
    const { data: leadHistory } = await request<Page<Activity>>(
      'GET',
      `${activity}?entityType=LEAD&entityId=${lead.id}`,
      200,
      memberActor,
    );
    assert.deepEqual(leadHistory.items.map(({ action }) => action).sort(), [
      'ARCHIVED',
      'CREATED',
    ]);
    assert.deepEqual(
      full.items.find(({ entityId }) => entityId === note.id)?.actor,
      { id: member.userId, displayName: 'Activity Member' },
    );
    const serialized = JSON.stringify(full);
    for (const sensitive of [
      member.email,
      'Synthetic private lead contents',
      'Synthetic note title',
      'Synthetic private note body',
      '120.50',
      'passwordHash',
    ]) {
      assert.ok(!serialized.includes(sensitive));
    }
    const { data: beforeBoundary } = await request<Page<Activity>>(
      'GET',
      `${activity}?to=2028-02-29`,
      200,
      ownerActor,
    );
    assert.deepEqual(beforeBoundary, { items: [], nextCursor: null });
    await request('GET', activity, 401);
    await request('GET', activity, 404, outsiderActor);
    await request('GET', `${activity}?entityId=${lead.id}`, 400, ownerActor);
    await request(
      'GET',
      `${activity}?entityType=LEAD&entityId=${foreignLead.id}`,
      404,
      ownerActor,
    );
    await request(
      'GET',
      `${activity}?entityType=NOTE&entityId=${lead.id}`,
      404,
      ownerActor,
    );
    await request('GET', `${activity}?limit=101`, 400, ownerActor);
    await request('GET', `${activity}?after=invalid`, 400, ownerActor);
    const { data: foreignPage } = await request<Page<Activity>>(
      'GET',
      `${foreignRoot}/activity?limit=1`,
      200,
      outsiderActor,
    );
    assert.ok(foreignPage.nextCursor);
    await request(
      'GET',
      `${activity}?after=${cursor(foreignPage.nextCursor)}`,
      404,
      ownerActor,
    );
    const { data: leadPage } = await request<Page<Activity>>(
      'GET',
      `${activity}?entityType=LEAD&limit=1`,
      200,
      ownerActor,
    );
    assert.ok(leadPage.nextCursor);
    await request(
      'GET',
      `${activity}?entityType=NOTE&after=${cursor(leadPage.nextCursor)}`,
      404,
      ownerActor,
    );
    await request(
      'GET',
      `${activity}?to=2028-02-29&after=${cursor(leadPage.nextCursor)}`,
      404,
      ownerActor,
    );

    const membership = await client.membership.findUniqueOrThrow({
      where: {
        organizationId_userId: {
          organizationId: owner.organizationId,
          userId: member.userId,
        },
      },
    });
    await request(
      'DELETE',
      `${root}/members/${membership.id}`,
      204,
      ownerActor,
    );
    await request('GET', activity, 404, memberActor);
    const { data: retained } = await request<Page<Activity>>(
      'GET',
      activity,
      200,
      ownerActor,
    );
    assert.deepEqual(retained, full);
  },
);

test(
  'audits successful administrative changes without revealing secrets or allowing ordinary edits',
  { skip: !testDatabaseUrl, timeout: 90_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const owner = await signup('Audit Owner');
    const colleague = await signup('Audit Colleague');
    const root = organization(owner.organizationId);
    const foreignRoot = organization(colleague.organizationId);
    const actor = { cookie: owner.cookie };
    const colleagueActor = { cookie: colleague.cookie };
    const audit = `${root}/audit`;
    const list = (after?: string) =>
      request<Page<Audit>>(
        'GET',
        `${audit}?limit=2${after ? `&after=${cursor(after)}` : ''}`,
        200,
        actor,
      );
    await request('GET', audit, 401);
    await request('GET', audit, 404, colleagueActor);
    await request('PATCH', root, 403, {
      ...actor,
      origin: 'https://example.test',
      body: { name: 'Blocked rename' },
    });
    await request('PATCH', root, 200, {
      ...actor,
      body: { name: 'Synthetic renamed team' },
    });

    async function invite(email: string, tenant = root, issuer = actor) {
      return (
        await request<{ id: string; token: string }>(
          'POST',
          `${tenant}/invitations`,
          201,
          {
            ...issuer,
            body: { email, role: 'MEMBER' },
          },
        )
      ).data;
    }
    const foreignInvitation = await invite(
      syntheticEmail('audit-foreign'),
      foreignRoot,
      colleagueActor,
    );
    const { data: foreignPage } = await request<Page<Audit>>(
      'GET',
      `${foreignRoot}/audit?limit=1`,
      200,
      colleagueActor,
    );
    assert.ok(foreignPage.nextCursor);
    await request(
      'GET',
      `${audit}?after=${cursor(foreignPage.nextCursor)}`,
      404,
      actor,
    );
    await request(
      'DELETE',
      `${root}/invitations/${foreignInvitation.id}`,
      404,
      actor,
    );

    const invitation = await invite(colleague.email);
    const acceptance = await Promise.all([
      request('POST', '/invitations/accept', [200, 404], {
        ...colleagueActor,
        body: { token: invitation.token },
      }),
      request('POST', '/invitations/accept', [200, 404], {
        ...colleagueActor,
        body: { token: invitation.token },
      }),
    ]);
    assert.deepEqual(acceptance.map(({ status }) => status).sort(), [200, 404]);
    await request('GET', audit, 403, colleagueActor);
    const membership = await client.membership.findUniqueOrThrow({
      where: {
        organizationId_userId: {
          organizationId: owner.organizationId,
          userId: colleague.userId,
        },
      },
    });
    const memberPath = `${root}/members/${membership.id}`;
    await request('PATCH', memberPath, 403, {
      ...actor,
      body: { role: 'OWNER' },
    });
    await request('PATCH', memberPath, 204, {
      ...actor,
      body: { role: 'ADMIN' },
    });
    await request('GET', audit, 200, colleagueActor);
    const { data: assigned } = await request<RecordView>(
      'POST',
      `${root}/companies`,
      201,
      {
        ...actor,
        body: { name: 'Synthetic assigned company', assigneeId: membership.id },
      },
    );
    const canceled = await invite(syntheticEmail('audit-canceled'));
    await request('DELETE', `${root}/invitations/${canceled.id}`, 204, actor);
    await request('DELETE', memberPath, 204, actor);
    await request('GET', audit, 404, colleagueActor);
    assert.equal(
      (await client.company.findUniqueOrThrow({ where: { id: assigned.id } }))
        .assigneeId,
      null,
    );
    assert.equal(
      await client.membership.count({ where: { id: membership.id } }),
      0,
    );

    const rows: Audit[] = [];
    let after: string | undefined;
    for (let index = 0; index < 6; index += 1) {
      const { data: page, headers } = await list(after);
      assert.equal(headers.get('cache-control'), 'no-store');
      rows.push(...page.items);
      after = page.nextCursor ?? undefined;
      if (!after) break;
    }
    assert.equal(after, undefined);
    assert.equal(new Set(rows.map(({ id }) => id)).size, 8);
    assert.deepEqual(rows.map(({ action }) => action).sort(), [
      'INVITATION_ACCEPTED',
      'INVITATION_CREATED',
      'INVITATION_CREATED',
      'INVITATION_REVOKED',
      'MEMBERSHIP_REMOVED',
      'MEMBERSHIP_ROLE_CHANGED',
      'ORGANIZATION_CREATED',
      'ORGANIZATION_RENAMED',
    ]);
    const accepted = rows.find(
      ({ action }) => action === 'INVITATION_ACCEPTED',
    );
    assert.equal(accepted?.entityId, invitation.id);
    assert.deepEqual(accepted?.actor, {
      id: colleague.userId,
      displayName: 'Audit Colleague',
    });
    const changed = rows.find(
      ({ action }) => action === 'MEMBERSHIP_ROLE_CHANGED',
    );
    assert.equal(changed?.entityId, membership.id);
    assert.equal(changed?.previousRole, 'MEMBER');
    assert.equal(changed?.newRole, 'ADMIN');
    const removed = rows.find(({ action }) => action === 'MEMBERSHIP_REMOVED');
    assert.equal(removed?.entityId, membership.id);
    assert.equal(removed?.clearedAssignments, 1);
    assert.equal(removed?.actor.id, owner.userId);
    const { data: empty } = await request<Page<Audit>>(
      'GET',
      `${audit}?to=2000-01-01`,
      200,
      actor,
    );
    assert.deepEqual(empty, { items: [], nextCursor: null });
    const serialized = JSON.stringify(rows);
    for (const sensitive of [
      invitation.token,
      canceled.token,
      colleague.email,
      owner.email,
      'tokenHash',
      'passwordHash',
      'Synthetic renamed team',
      foreignInvitation.id,
    ]) {
      assert.ok(!serialized.includes(sensitive));
    }
    await request('DELETE', `${audit}/${rows[0]!.id}`, 404, actor);
    await request('PATCH', `${audit}/${rows[0]!.id}`, 404, {
      ...actor,
      body: { action: 'UPDATED' },
    });
    const secondInvite = await invite(colleague.email);
    await request('POST', '/invitations/accept', 200, {
      ...colleagueActor,
      body: { token: secondInvite.token },
    });
    const successor = await client.membership.findUniqueOrThrow({
      where: {
        organizationId_userId: {
          organizationId: owner.organizationId,
          userId: colleague.userId,
        },
      },
    });
    await request('POST', `${root}/ownership`, 204, {
      ...actor,
      body: { membershipId: successor.id },
    });
    const { data: transferred } = await request<Page<Audit>>(
      'GET',
      audit,
      200,
      colleagueActor,
    );
    const transfer = transferred.items.find(
      ({ action }) => action === 'OWNERSHIP_TRANSFERRED',
    );
    assert.equal(transfer?.entityId, successor.id);
    assert.equal(transfer?.actor.id, owner.userId);
    assert.equal(transfer?.newRole, 'OWNER');
    await request('GET', audit, 200, actor);
  },
);
