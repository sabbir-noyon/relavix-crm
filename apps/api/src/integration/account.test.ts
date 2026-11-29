import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import {
  password,
  startIntegrationApp,
  syntheticEmail,
  testDatabaseUrl,
} from './fixtures.js';

test(
  'authenticates accounts and rejects replaying revoked or expired sessions',
  { skip: !testDatabaseUrl, timeout: 60_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const anonymous = await request('GET', '/auth/session', 401);
    assert.equal(anonymous.headers.get('cache-control'), 'no-store');
    const email = syntheticEmail('alice');
    const account = await signup('Alice', email.toUpperCase());
    const user = await client.user.findUniqueOrThrow({ where: { email } });
    assert.ok(user.passwordHash.startsWith('scrypt-v1$'));
    assert.ok(!user.passwordHash.includes(password));

    const valid = await request<{ user: { email: string } }>(
      'GET',
      '/auth/session',
      200,
      {
        cookie: account.cookie,
      },
    );
    assert.equal(valid.data.user.email, email);
    assert.ok(!JSON.stringify(valid.data).includes('passwordHash'));

    const rejected = await request('POST', '/auth/login', 401, {
      body: { email, password: 'An incorrect passphrase' },
    });
    const unknown = await request('POST', '/auth/login', 401, {
      body: { email: syntheticEmail('missing'), password },
    });
    assert.deepEqual(rejected.data, unknown.data);
    await request('PATCH', '/auth/profile', 403, {
      cookie: account.cookie,
      origin: 'http://other.example.test',
      body: { displayName: 'Rejected change' },
    });
    await request('PATCH', '/auth/profile', 403, {
      cookie: account.cookie,
      marker: null,
      body: { displayName: 'Rejected change' },
    });
    const profile = await request<{ user: { displayName: string } }>(
      'PATCH',
      '/auth/profile',
      200,
      {
        cookie: account.cookie,
        body: { displayName: 'Alice Updated' },
      },
    );
    assert.equal(profile.data.user.displayName, 'Alice Updated');

    const login = await request('POST', '/auth/login', 200, {
      cookie: account.cookie,
      body: { email, password },
    });
    const cookieHeader = login.headers.get('set-cookie');
    assert.ok(cookieHeader);
    assert.ok(
      cookieHeader.includes('HttpOnly') &&
        cookieHeader.includes('SameSite=Lax'),
    );
    assert.ok(cookieHeader.includes('Path=/'));
    const cookie = cookieHeader.split(';', 1)[0];
    assert.ok(cookie && cookie !== account.cookie);
    const token = cookie.slice(cookie.indexOf('=') + 1);
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const session = await client.authSession.findUniqueOrThrow({
      where: { tokenHash },
    });
    assert.equal(session.userId, account.userId);
    assert.ok(
      session.expiresAt.getTime() - session.createdAt.getTime() <=
        7 * 24 * 60 * 60 * 1000,
    );
    await request('GET', '/auth/session', 401, { cookie: account.cookie });

    const logout = await request('POST', '/auth/logout', 204, { cookie });
    assert.ok(logout.headers.get('set-cookie')?.includes('Max-Age=0'));
    await request('GET', '/auth/session', 401, { cookie });
    assert.equal(await client.authSession.count({ where: { tokenHash } }), 0);

    const expires = await request('POST', '/auth/login', 200, {
      body: { email, password },
    });
    const expiringCookie = expires.headers.get('set-cookie')?.split(';', 1)[0];
    assert.ok(expiringCookie);
    const expiringToken = expiringCookie.slice(expiringCookie.indexOf('=') + 1);
    const expiringHash = createHash('sha256')
      .update(expiringToken)
      .digest('hex');
    await client.authSession.update({
      where: { tokenHash: expiringHash },
      data: {
        createdAt: new Date(Date.now() - 3_600_000),
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    await request('GET', '/auth/session', 401, { cookie: expiringCookie });
  },
);
