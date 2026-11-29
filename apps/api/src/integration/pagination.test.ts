import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import {
  startIntegrationApp,
  syntheticEmail,
  testDatabaseUrl,
} from './fixtures.js';

type IdList = { id: string }[];

test(
  'pages organization lists deterministically and rejects foreign cursors',
  { skip: !testDatabaseUrl, timeout: 60_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const alpha = await signup('Page Alpha');
    const beta = await signup('Page Beta');
    const alphaActor = { cookie: alpha.cookie };
    const betaActor = { cookie: beta.cookie };
    const team = `/organizations/${alpha.organizationId}/members`;
    const history = `/organizations/${alpha.organizationId}/invitations`;
    const tiedTime = new Date(Date.now() - 5_000);

    const users = await client.user.createManyAndReturn({
      data: Array.from({ length: 52 }, () => ({
        email: syntheticEmail('page-roster'),
        displayName: 'Synthetic roster record',
        passwordHash: 'Signing in is disabled for this synthetic record',
      })),
      select: { id: true },
    });
    await client.membership.createMany({
      data: users.map(({ id }) => ({
        organizationId: alpha.organizationId,
        userId: id,
        role: 'MEMBER',
        createdAt: tiedTime,
      })),
    });
    await client.invitation.createMany({
      data: Array.from({ length: 52 }, () => ({
        organizationId: alpha.organizationId,
        createdById: alpha.userId,
        email: syntheticEmail('page-invitation'),
        tokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
        role: 'MEMBER',
        createdAt: tiedTime,
        expiresAt: new Date(tiedTime.getTime() + 48 * 60 * 60 * 1000),
      })),
    });
    const { data: foreignMember } = await request<IdList>(
      'GET',
      `/organizations/${beta.organizationId}/members`,
      200,
      betaActor,
    );
    const { data: foreignInvitation } = await request<{ id: string }>(
      'POST',
      `/organizations/${beta.organizationId}/invitations`,
      201,
      {
        ...betaActor,
        body: { email: syntheticEmail('page-foreign'), role: 'MEMBER' },
      },
    );
    assert.ok(foreignMember[0]?.id);
    for (const [path, count, foreignCursor] of [
      [team, 53, foreignMember[0].id],
      [history, 52, foreignInvitation.id],
    ] as const) {
      const { data: first } = await request<IdList>(
        'GET',
        path,
        200,
        alphaActor,
      );
      assert.equal(first.length, 50);
      const cursor = first.at(-1)?.id;
      assert.ok(cursor);
      const { data: second } = await request<IdList>(
        'GET',
        `${path}?after=${cursor}`,
        200,
        alphaActor,
      );
      assert.equal(second.length, count - 50);
      const merged = new Set([...first, ...second].map(({ id }) => id));
      assert.equal(merged.size, count);
      await request('GET', `${path}?after=${foreignCursor}`, 404, alphaActor);
      await request('GET', `${path}?after=not-a-uuid`, 400, alphaActor);
      await request('GET', `${path}?after=${cursor}`, 404, betaActor);
    }
  },
);
