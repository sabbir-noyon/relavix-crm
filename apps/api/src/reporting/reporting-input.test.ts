import assert from 'node:assert/strict';
import test from 'node:test';
import { readReportFilters } from './reporting-input.js';

test('report bounds accept valid UTC calendar dates and module status filters', () => {
  assert.deepEqual(readReportFilters({ from: '2028-02-29' }), {
    from: '2028-02-29',
    to: null,
    assigneeId: undefined,
    leadStatus: undefined,
    dealStatus: undefined,
    taskStatus: undefined,
  });
  assert.deepEqual(
    readReportFilters({
      to: '2028-03-01',
      assigneeId: 'ABCDEF10-1234-4321-ABCD-123456789ABC',
      leadStatus: 'LOST',
      dealStatus: 'WON',
      taskStatus: 'DONE',
    }),
    {
      from: null,
      to: '2028-03-01',
      assigneeId: 'abcdef10-1234-4321-abcd-123456789abc',
      leadStatus: 'LOST',
      dealStatus: 'WON',
      taskStatus: 'DONE',
    },
  );
});

test('report filters reject invalid, duplicate and unsupported input', () => {
  for (const invalid of [
    { from: '2027-02-29' },
    { from: '2028-01-01T00:00:00Z' },
    { to: '0000-12-31' },
    { from: ['2028-01-01', '2028-01-01'] },
    { from: '2028-03-01', to: '2028-03-01' },
    { from: '2028-03-01', to: '2028-02-29' },
    { assigneeId: 'bad-id' },
    { leadStatus: 'WON' },
    { dealStatus: 'ARCHIVED' },
    { taskStatus: ['OPEN', 'DONE'] },
    { organizationId: 'alternate' },
  ]) {
    assert.throws(() => readReportFilters(invalid), { status: 400 });
  }
});
