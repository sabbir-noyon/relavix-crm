import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PasswordService } from './password.service.js';

test('salted password hashes validate only their password', async () => {
  const passwords = new PasswordService();
  const password = 'a unique passphrase';
  const first = await passwords.hash(password);
  const second = await passwords.hash(password);
  assert.match(first, /^scrypt-v1\$[\da-f]{32}\$[\da-f]{64}$/);
  assert.notEqual(first, second);
  assert.equal(await passwords.verify(password, first), true);
  assert.equal(await passwords.verify('incorrect passphrase', first), false);
  assert.equal(await passwords.verify(password, undefined), false);
  assert.equal(await passwords.verify(password, 'invalid hash'), false);
});

test('rejects work above the concurrency budget and releases capacity', async () => {
  const passwords = new PasswordService();
  const active = [
    passwords.hash('first passphrase'),
    passwords.hash('second passphrase'),
  ];
  await assert.rejects(passwords.hash('third passphrase'), /busy/);
  await Promise.all(active);
  assert.match(await passwords.hash('next passphrase'), /^scrypt-v1\$/);
});
