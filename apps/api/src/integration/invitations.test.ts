import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { startIntegrationApp, testDatabaseUrl } from './fixtures.js';

type IssuedInvite = { id: string; token: string; expiresAt: string };

test(
  'keeps invitation tokens private, scoped, expiring and single-use under concurrent acceptance',
  { skip: !testDatabaseUrl, timeout: 60_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const owner = await signup('Invitation Owner');
    const guest = await signup('Invitation Guest');
    const other = await signup('Wrong Recipient');
    const invitationPath = `/organizations/${owner.organizationId}/invitations`;
    const ownerActor = { cookie: owner.cookie };
    const guestActor = { cookie: guest.cookie };
    const role = 'ADMIN';
    const invite = () =>
      request<IssuedInvite>('POST', invitationPath, 201, {
        ...ownerActor,
        body: { email: guest.email, role },
      });
    const accept = (token: string, status: number | readonly number[]) =>
      request<{ organizationId: string }>(
        'POST',
        '/invitations/accept',
        status,
        {
          ...guestActor,
          body: { token },
        },
      );

    const first = await invite();
    assert.equal(first.headers.get('cache-control'), 'no-store');
    const saved = await client.invitation.findUniqueOrThrow({
      where: { id: first.data.id },
    });
    const tokenHash = createHash('sha256')
      .update(first.data.token)
      .digest('hex');
    assert.ok(
      saved.tokenHash === tokenHash && saved.tokenHash !== first.data.token,
    );
    assert.ok(saved.email === guest.email && saved.role === role);
    assert.equal(saved.expiresAt.toISOString(), first.data.expiresAt);
    assert.equal(
      saved.expiresAt.getTime() - saved.createdAt.getTime(),
      48 * 60 * 60 * 1000,
    );
    const list = await request('GET', invitationPath, 200, ownerActor);
    assert.ok(!JSON.stringify(list.data).includes(first.data.token));
    assert.ok(!JSON.stringify(list.data).includes('tokenHash'));
    await request('POST', invitationPath, 409, {
      ...ownerActor,
      body: { email: guest.email, role },
    });
    const mismatch = await request('POST', '/invitations/accept', 404, {
      cookie: other.cookie,
      body: { token: first.data.token },
    });
    const invalid = await accept('invalid', 404);
    assert.deepEqual(mismatch.data, invalid.data);
    await request('POST', '/invitations/accept', 401, {
      body: { token: first.data.token },
    });
    await request(
      'DELETE',
      `${invitationPath}/${first.data.id}`,
      204,
      ownerActor,
    );
    await assert.doesNotReject(() => accept(first.data.token, 404));

    const expired = await invite();
    await client.invitation.update({
      where: { id: expired.data.id },
      data: {
        createdAt: new Date(Date.now() - 3_600_000),
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    await accept(expired.data.token, 404);

    const fresh = await invite();
    const results = await Promise.all([
      accept(fresh.data.token, [200, 404]),
      accept(fresh.data.token, [200, 404]),
    ]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 404]);
    assert.equal(
      results.find(({ status }) => status === 200)?.data.organizationId,
      owner.organizationId,
    );
    const membership = await client.membership.findUniqueOrThrow({
      where: {
        organizationId_userId: {
          organizationId: owner.organizationId,
          userId: guest.userId,
        },
      },
    });
    assert.equal(membership.role, role);
    const used = await client.invitation.findUniqueOrThrow({
      where: { id: fresh.data.id },
    });
    assert.ok(used.acceptedAt && !used.revokedAt);
    assert.equal(used.acceptedById, guest.userId);
    await accept(fresh.data.token, 404);
    await request(
      'DELETE',
      `${invitationPath}/${fresh.data.id}`,
      409,
      ownerActor,
    );
  },
);
