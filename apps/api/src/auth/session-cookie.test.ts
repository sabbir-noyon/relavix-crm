import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  hashSessionToken,
  issueSessionToken,
  readSessionToken,
  sessionCookie,
} from './session-cookie.js';

test('issues opaque random tokens and hashes them separately', () => {
  const first = issueSessionToken();
  const second = issueSessionToken();
  assert.equal(Buffer.from(first.token, 'base64url').length, 32);
  assert.match(first.tokenHash, /^[a-f0-9]{64}$/);
  assert.equal(first.tokenHash, hashSessionToken(first.token));
  assert.notEqual(first.token, second.token);
  assert.notEqual(first.token, first.tokenHash);
});

test('sets and expires cookies with the appropriate name and attributes', () => {
  const { token } = issueSessionToken();
  assert.equal(
    sessionCookie(token, false),
    `relavix_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`,
  );
  assert.equal(
    sessionCookie(token, true),
    `__Host-relavix_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800; Secure`,
  );
  assert.equal(
    sessionCookie(undefined, true),
    '__Host-relavix_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure',
  );
});

test('reads only canonical tokens from the configured cookie name', () => {
  const { token } = issueSessionToken();
  assert.equal(
    readSessionToken(`other=yes; relavix_session=${token}`, false),
    token,
  );
  assert.equal(readSessionToken(`relavix_session=${token}`, true), undefined);
  assert.equal(
    readSessionToken(`__Host-relavix_session=${token}`, true),
    token,
  );
  assert.equal(readSessionToken('relavix_session=malformed', false), undefined);
  assert.equal(
    readSessionToken(`relavix_session=${'A'.repeat(42)}B`, false),
    undefined,
  );
  assert.equal(
    readSessionToken(
      `relavix_session=${token}; relavix_session=${token}`,
      false,
    ),
    undefined,
  );
});
