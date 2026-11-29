import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateEnvironment } from './environment.js';

const databaseUrl = 'postgresql://127.0.0.1:43103/relavix_crm_test';

test('accepts a PostgreSQL URL and defaults to the project API port', () => {
  assert.deepEqual(validateEnvironment({ DATABASE_URL: databaseUrl }), {
    databaseUrl,
    port: 43101,
    appOrigin: 'http://127.0.0.1:43100',
    cookieSecure: false,
  });
});

test('uses secure cookies for an HTTPS browser origin', () => {
  const env = validateEnvironment({
    DATABASE_URL: databaseUrl,
    APP_ORIGIN: 'https://crm.example.com',
    NODE_ENV: 'production',
  });
  assert.equal(env.appOrigin, 'https://crm.example.com');
  assert.equal(env.cookieSecure, true);
});

test('enforces a canonical browser origin and HTTPS in production', () => {
  for (const origin of [
    '*',
    'https://crm.example.com/',
    'https://crm.example.com/app',
    'http://crm.example.com',
    'https://name@crm.example.com',
  ]) {
    assert.throws(
      () =>
        validateEnvironment({ DATABASE_URL: databaseUrl, APP_ORIGIN: origin }),
      /APP_ORIGIN/,
    );
  }
  assert.throws(
    () =>
      validateEnvironment({
        DATABASE_URL: databaseUrl,
        NODE_ENV: 'production',
      }),
    /APP_ORIGIN/,
  );
});

test('accepts an explicit API port', () => {
  assert.equal(
    validateEnvironment({ DATABASE_URL: databaseUrl, API_PORT: '43109' }).port,
    43109,
  );
});

test('requires a PostgreSQL connection URL with a host and database', () => {
  for (const value of [
    '',
    'invalid',
    'https://localhost/database',
    'postgresql://localhost/',
  ]) {
    assert.throws(
      () => validateEnvironment({ DATABASE_URL: value }),
      /DATABASE_URL/,
    );
  }
  assert.throws(() => validateEnvironment({}), /DATABASE_URL/);
});

test('rejects non-integer, empty and out-of-range ports', () => {
  for (const value of ['', '0', '-1', '23.5', '65536', '4e4']) {
    assert.throws(
      () => validateEnvironment({ DATABASE_URL: databaseUrl, API_PORT: value }),
      /API_PORT/,
    );
  }
});
