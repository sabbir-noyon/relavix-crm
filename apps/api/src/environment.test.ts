import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateEnvironment } from './environment.js';

const databaseUrl = 'postgresql://127.0.0.1:43103/relavix_crm_test';

test('accepts a PostgreSQL URL and defaults to the project API port', () => {
  assert.deepEqual(validateEnvironment({ DATABASE_URL: databaseUrl }), {
    databaseUrl,
    port: 43101,
  });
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
