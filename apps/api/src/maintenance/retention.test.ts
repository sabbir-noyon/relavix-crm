import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readRetentionDatabaseUrl, readRetentionOptions } from './retention.js';

test('retention requires a named target and an explicit application flag', () => {
  assert.deepEqual(readRetentionOptions(['--database=relavix_crm']), {
    databaseName: 'relavix_crm',
    batchSize: 100,
    apply: false,
  });
  assert.deepEqual(
    readRetentionOptions([
      '--database=relavix_crm',
      '--apply',
      '--batch-size=500',
    ]),
    { databaseName: 'relavix_crm', batchSize: 500, apply: true },
  );
  for (const args of [
    [],
    ['--database=relavix_crm', '--database=other'],
    ['--database=relavix_crm', '--batch-size=0'],
    ['--database=relavix_crm', '--batch-size=501'],
    ['--database=relavix_crm', '--batch-size=20.5'],
    ['--database=relavix_crm', '--apply=false'],
    ['--database=../relavix_crm'],
  ]) {
    assert.throws(() => readRetentionOptions(args));
  }
});

test('the operator URL must explicitly select the named PostgreSQL database', () => {
  const url = 'postgresql://localhost:55432/relavix_crm';
  assert.equal(readRetentionDatabaseUrl(url, 'relavix_crm'), url);
  assert.throws(() => readRetentionDatabaseUrl(url, 'relavix_crm_owner_qa'));
  assert.throws(() => readRetentionDatabaseUrl(undefined, 'relavix_crm'));
  assert.throws(() =>
    readRetentionDatabaseUrl('https://localhost/relavix_crm', 'relavix_crm'),
  );
});
