import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  startIntegrationApp,
  syntheticEmail,
  testDatabaseUrl,
} from './fixtures.js';

type Roster = { id: string; userId: string; role: string }[];
type CreatedInvitation = { id: string; token: string };

test(
  'enforces tenant, related-record and role boundaries through the HTTP API',
  { skip: !testDatabaseUrl, timeout: 60_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const alpha = await signup('Alpha');
    const beta = await signup('Beta');
    const invited = await signup('Invitee');
    const alphaPath = `/organizations/${alpha.organizationId}`;
    const betaPath = `/organizations/${beta.organizationId}`;
    const alphaActor = { cookie: alpha.cookie };
    const betaActor = { cookie: beta.cookie };
    const invitedActor = { cookie: invited.cookie };

    const { data: betaRoster } = await request<Roster>(
      'GET',
      `${betaPath}/members`,
      200,
      betaActor,
    );
    const betaMembershipId = betaRoster[0]?.id;
    assert.ok(betaMembershipId);
    const { data: betaInvite } = await request<CreatedInvitation>(
      'POST',
      `${betaPath}/invitations`,
      201,
      {
        ...betaActor,
        body: { email: syntheticEmail('beta-recipient'), role: 'MEMBER' },
      },
    );

    await request('GET', alphaPath, 401);
    await request('GET', betaPath, 404, alphaActor);
    await request('PATCH', betaPath, 404, {
      ...alphaActor,
      body: { name: 'Denied name' },
    });
    await request('GET', `${betaPath}/members`, 404, alphaActor);
    await request('GET', `${betaPath}/invitations`, 404, alphaActor);
    await request('POST', `${betaPath}/invitations`, 404, {
      ...alphaActor,
      body: { email: invited.email, role: 'ADMIN' },
    });
    await request('POST', '/auth/active-organization', 404, {
      ...alphaActor,
      body: { organizationId: beta.organizationId },
    });
    await request('PATCH', `${alphaPath}/members/${betaMembershipId}`, 404, {
      ...alphaActor,
      body: { role: 'MEMBER' },
    });
    await request(
      'DELETE',
      `${alphaPath}/members/${betaMembershipId}`,
      404,
      alphaActor,
    );
    await request('POST', `${alphaPath}/ownership`, 404, {
      ...alphaActor,
      body: { membershipId: betaMembershipId },
    });
    await request(
      'DELETE',
      `${alphaPath}/invitations/${betaInvite.id}`,
      404,
      alphaActor,
    );

    await request('PATCH', alphaPath, 200, {
      ...alphaActor,
      body: { name: 'Synthetic Alpha Renamed' },
    });
    const betaAfter = await client.organization.findUniqueOrThrow({
      where: { id: beta.organizationId },
    });
    assert.equal(betaAfter.name, 'Synthetic Beta');
    assert.equal(
      await client.membership.count({
        where: { id: betaMembershipId, role: 'OWNER' },
      }),
      1,
    );
    assert.equal(
      await client.invitation.count({
        where: { id: betaInvite.id, revokedAt: null },
      }),
      1,
    );

    const { data: invitation } = await request<CreatedInvitation>(
      'POST',
      `${alphaPath}/invitations`,
      201,
      {
        ...alphaActor,
        body: { email: invited.email, role: 'MEMBER' },
      },
    );
    await request('POST', '/invitations/accept', 200, {
      ...invitedActor,
      body: { token: invitation.token },
    });
    await request('GET', alphaPath, 200, invitedActor);
    await request('GET', `${alphaPath}/members`, 403, invitedActor);
    await request('PATCH', alphaPath, 403, {
      ...invitedActor,
      body: { name: 'Denied name' },
    });
    await request('POST', `${alphaPath}/invitations`, 403, {
      ...invitedActor,
      body: { email: syntheticEmail('role-denial'), role: 'MEMBER' },
    });
    const { data: roster } = await request<Roster>(
      'GET',
      `${alphaPath}/members`,
      200,
      alphaActor,
    );
    const ownerId = roster.find(({ userId }) => userId === alpha.userId)?.id;
    const memberId = roster.find(({ userId }) => userId === invited.userId)?.id;
    assert.ok(ownerId && memberId);
    await request('DELETE', `${alphaPath}/members/${ownerId}`, 403, alphaActor);
    await request('PATCH', `${alphaPath}/members/${memberId}`, 403, {
      ...alphaActor,
      body: { role: 'OWNER' },
    });
    await request('PATCH', `${alphaPath}/members/${memberId}`, 204, {
      ...alphaActor,
      body: { role: 'ADMIN' },
    });
    await request('GET', `${alphaPath}/members`, 200, invitedActor);
    await request(
      'DELETE',
      `${alphaPath}/members/${ownerId}`,
      403,
      invitedActor,
    );
    await request('POST', `${alphaPath}/invitations`, 403, {
      ...invitedActor,
      body: { email: syntheticEmail('admin-denial'), role: 'ADMIN' },
    });

    await request('POST', '/auth/active-organization', 200, {
      ...invitedActor,
      body: { organizationId: alpha.organizationId },
    });
    await request(
      'DELETE',
      `${alphaPath}/members/${memberId}`,
      204,
      alphaActor,
    );
    await request('GET', alphaPath, 404, invitedActor);
    const { data: fallback } = await request<{ activeOrganizationId: string }>(
      'GET',
      '/auth/session',
      200,
      invitedActor,
    );
    assert.equal(fallback.activeOrganizationId, invited.organizationId);

    const { data: reinvite } = await request<CreatedInvitation>(
      'POST',
      `${alphaPath}/invitations`,
      201,
      {
        ...alphaActor,
        body: { email: invited.email, role: 'MEMBER' },
      },
    );
    await request('POST', '/invitations/accept', 200, {
      ...invitedActor,
      body: { token: reinvite.token },
    });
    const { data: rejoined } = await request<{ activeOrganizationId: string }>(
      'GET',
      '/auth/session',
      200,
      invitedActor,
    );
    assert.equal(rejoined.activeOrganizationId, invited.organizationId);
    const { data: restored } = await request<Roster>(
      'GET',
      `${alphaPath}/members`,
      200,
      alphaActor,
    );
    const successorId = restored.find(
      ({ userId }) => userId === invited.userId,
    )?.id;
    assert.ok(successorId);
    await request('POST', `${alphaPath}/ownership`, 204, {
      ...alphaActor,
      body: { membershipId: successorId },
    });
    await request('POST', `${alphaPath}/ownership`, 403, {
      ...alphaActor,
      body: { membershipId: ownerId },
    });
    await request('PATCH', alphaPath, 403, {
      ...alphaActor,
      body: { name: 'Denied name' },
    });
    await request('PATCH', alphaPath, 200, {
      ...invitedActor,
      body: { name: 'Synthetic Transferred' },
    });
    const owners = await client.membership.findMany({
      where: { organizationId: alpha.organizationId, role: 'OWNER' },
    });
    assert.equal(owners.length, 1);
    assert.equal(owners[0]?.userId, invited.userId);
  },
);
