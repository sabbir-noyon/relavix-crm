import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  normalizeEmail,
  readLogin,
  readProfile,
  readSignup,
} from './auth-input.js';

test('normalizes account identity and preserves password characters', () => {
  assert.deepEqual(
    readSignup({
      email: '  Sales+West@Example.test ',
      password: '  chosen phrase ',
      displayName: ' Sales manager ',
      organizationName: ' West Region ',
    }),
    {
      email: 'sales+west@example.test',
      password: '  chosen phrase ',
      displayName: 'Sales manager',
      organizationName: 'West Region',
    },
  );
});

test('rejects malformed addresses, unknown fields and invalid names', () => {
  for (const email of [
    'x@local',
    'x..y@example.test',
    'a@-domain.test',
    `${'x'.repeat(65)}@example.test`,
  ]) {
    assert.throws(() => normalizeEmail(email), /valid email/);
  }
  assert.throws(
    () => readProfile({ displayName: 'My name', role: 'OWNER' }),
    /unexpected field/,
  );
  assert.throws(
    () => readProfile({ displayName: 'First\u0000Last' }),
    /Display name/,
  );
});

test('accepts bounded Unicode passwords and rejects unpaired surrogates', () => {
  const email = 'sales@example.test';
  const password = '🌍'.repeat(128);
  assert.equal(readLogin({ email, password }).password, password);
  for (const password of [
    'x'.repeat(11),
    '🌍'.repeat(129),
    `${'x'.repeat(12)}\ud800`,
  ]) {
    assert.throws(() => readLogin({ email, password }), /12 to 128/);
  }
});
