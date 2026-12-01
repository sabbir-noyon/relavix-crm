import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { readActivityQuery, readAuditQuery } from './history-input.js';

const id = 'f0a432e6-5fd3-4e5a-9d27-a3718a620cba';

test('accepts UTC history filters and normalizes record and cursor IDs', () => {
  assert.deepEqual(readActivityQuery({}), { limit: 25 });
  assert.deepEqual(
    readActivityQuery({
      from: '2028-02-29',
      to: '2028-03-01',
      entityType: 'DEAL',
      entityId: id.toUpperCase(),
      after: `s.${id.toUpperCase()}`,
      limit: '100',
    }),
    {
      from: new Date('2028-02-29T00:00:00.000Z'),
      to: new Date('2028-03-01T00:00:00.000Z'),
      entityType: 'DEAL',
      entityId: id,
      after: { source: 's', id },
      limit: 100,
    },
  );
  assert.deepEqual(readAuditQuery({ after: `a.${id}`, limit: '1' }), {
    after: { source: 'a', id },
    limit: 1,
  });
});

test('rejects ambiguous filters, incorrect cursor sources and unbounded page sizes', () => {
  for (const filters of [
    { limit: ['1', '2'] },
    { limit: '0' },
    { limit: '101' },
    { limit: '1e2' },
    { from: '2027-02-29' },
    { from: '0000-01-01' },
    { to: '2028-03-01T00:00:00.000Z' },
    { from: '2028-03-01', to: '2028-03-01' },
    { from: '2028-03-02', to: '2028-03-01' },
    { entityType: ['CONTACT', 'COMPANY'] },
    { entityId: id },
    { after: `a.${id}` },
    { after: `s.${id}\n` },
  ]) {
    assert.throws(() => readActivityQuery(filters), BadRequestException);
  }
  for (const filters of [{ after: `c.${id}` }, { entityType: 'LEAD' }]) {
    assert.throws(() => readAuditQuery(filters), BadRequestException);
  }
});
