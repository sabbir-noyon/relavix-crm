import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BadRequestException } from '@nestjs/common';
import {
  readNoteCreate,
  readNotePatch,
  readTaskCreate,
  readTaskPatch,
  readWorkQuery,
  requireSingleRelatedRecord,
} from './work-input.js';

const relatedId = 'f0a432e6-5fd3-4e5a-9d27-a3718a620cba';
const actorId = '241d8ba3-95db-4ca8-aeef-9d3d25b78417';

test('validates task classifications and date-only calendar dates', () => {
  const task = readTaskCreate({
    title: '  Review proposal ',
    description: 'First line.\nSecond line.',
    status: 'OPEN',
    priority: 'HIGH',
    dueDate: '2028-02-29',
    assigneeId: actorId.toUpperCase(),
  });
  assert.equal(task.title, 'Review proposal');
  assert.equal(task.description, 'First line.\nSecond line.');
  assert.equal(task.dueDate?.toISOString(), '2028-02-29T00:00:00.000Z');
  assert.equal(task.assigneeId, actorId);
  for (const dueDate of [
    '2027-02-29',
    '2028-04-31',
    '2028-2-9',
    '2028-02-29T00:00:00Z',
  ]) {
    assert.throws(
      () => readTaskCreate({ title: 'Review', dueDate }),
      BadRequestException,
    );
  }
  assert.throws(
    () => readTaskCreate({ title: 'Review', priority: 'URGENT' }),
    BadRequestException,
  );
});

test('keeps note content plain and rejects author or system fields from clients', () => {
  const body = '\t<b>Literal text</b>\nThe next line.  ';
  assert.deepEqual(readNoteCreate({ title: 'Meeting', body }), {
    title: 'Meeting',
    body,
  });
  assert.throws(
    () => readNoteCreate({ title: 'Meeting', body, authorId: actorId }),
    BadRequestException,
  );
  assert.throws(
    () => readNotePatch({ version: 1, assigneeId: actorId, authorId: actorId }),
    BadRequestException,
  );
  assert.throws(
    () => readNoteCreate({ title: 'Meeting', body: ' '.repeat(3) }),
    BadRequestException,
  );
  assert.throws(
    () => readNoteCreate({ title: 'Meeting', body: 'x'.repeat(10001) }),
    BadRequestException,
  );
  assert.throws(
    () => readNoteCreate({ title: 'Meeting', body: 'Line\u0000line' }),
    BadRequestException,
  );
});

test('allows atomic link changes and rejects multiple simultaneous targets', () => {
  assert.deepEqual(
    readTaskPatch({ version: 3, leadId: null, dealId: relatedId }),
    {
      version: 3,
      fields: { leadId: null, dealId: relatedId },
    },
  );
  assert.throws(
    () => readTaskPatch({ version: 3, leadId: relatedId, dealId: relatedId }),
    BadRequestException,
  );
  assert.throws(
    () => requireSingleRelatedRecord({ leadId: relatedId, contactId: actorId }),
    BadRequestException,
  );
  assert.doesNotThrow(() =>
    requireSingleRelatedRecord({ leadId: null, contactId: actorId }),
  );
});

test('rejects missing or malformed versions and empty work edits', () => {
  for (const version of [undefined, 0, 1.5, '1']) {
    assert.throws(
      () => readTaskPatch({ version, title: 'Review' }),
      BadRequestException,
    );
  }
  assert.throws(() => readTaskPatch({ version: 1 }), BadRequestException);
  assert.throws(
    () => readNotePatch({ version: 1, archivedAt: null }),
    BadRequestException,
  );
});

test('enforces resource-specific filters and validates their calendar dates', () => {
  assert.deepEqual(
    readWorkQuery('tasks', {
      status: 'DONE',
      priority: 'LOW',
      dueBefore: '2028-02-29',
      archived: 'true',
    }),
    {
      archived: true,
      status: 'DONE',
      priority: 'LOW',
      dueBefore: new Date('2028-02-29T00:00:00.000Z'),
    },
  );
  assert.deepEqual(
    readWorkQuery('notes', {
      dealId: relatedId,
      after: actorId,
      q: '  Under review ',
    }),
    {
      archived: false,
      dealId: relatedId,
      after: actorId,
      q: 'Under review',
    },
  );
  assert.throws(
    () => readWorkQuery('notes', { status: 'OPEN' }),
    BadRequestException,
  );
  assert.throws(
    () => readWorkQuery('notes', { leadId: relatedId, dealId: actorId }),
    BadRequestException,
  );
  assert.throws(
    () => readWorkQuery('tasks', { dueBefore: '2027-02-29' }),
    BadRequestException,
  );
  assert.throws(
    () => readWorkQuery('tasks', { archived: ['true', 'false'] }),
    BadRequestException,
  );
});
