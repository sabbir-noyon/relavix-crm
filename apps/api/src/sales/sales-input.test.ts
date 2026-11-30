import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  readDealCreate,
  readDealPatch,
  readDealQuery,
  readDealStage,
  readMoney,
} from './deal-input.js';
import {
  readArchiveVersion,
  readDateOnly,
  readRestoreVersion,
  readVersion,
} from './sales-input.js';

const stageId = '881bfd03-c66a-41a8-afd5-9b721dbbdac4';

test('accepts only bounded decimal strings and zero fractional digits in JPY', () => {
  assert.equal(readMoney('999999999999.99', 'USD'), '999999999999.99');
  assert.equal(readMoney('0', 'JPY'), '0');
  for (const value of [
    -1,
    0.1,
    '-0.01',
    '+1',
    '1.001',
    '1e2',
    '1_000',
    '1000000000000',
    '',
    ' 1',
  ]) {
    assert.throws(() => readMoney(value, 'USD'), /nonnegative decimal text/);
  }
  assert.throws(() => readMoney('45.00', 'JPY'), /no fractional digits/);
});

test('accepts valid leap and low-year calendar dates without timezone conversion', () => {
  assert.equal(
    readDateOnly('2024-02-29', 'Date').toISOString(),
    '2024-02-29T00:00:00.000Z',
  );
  assert.equal(
    readDateOnly('0001-12-31', 'Date').toISOString().slice(0, 10),
    '0001-12-31',
  );
  for (const date of [
    '2023-02-29',
    '2024-04-31',
    '0000-01-01',
    '2024-2-02',
    '2024-12-31T01:00Z',
    20241130,
  ]) {
    assert.throws(() => readDateOnly(date, 'Date'), /valid calendar date/);
  }
});

test('validates create, patch and stage bodies without writable tenant fields', () => {
  const body = {
    title: ' Renewal ',
    value: '42.20',
    currency: 'GBP',
    stageId: stageId.toUpperCase(),
  };
  assert.deepEqual(readDealCreate(body), {
    ...body,
    title: 'Renewal',
    stageId,
  });
  assert.throws(
    () => readDealCreate({ ...body, currency: 'CAD' }),
    /supported currency/,
  );
  assert.throws(
    () => readDealCreate({ ...body, organizationId: stageId }),
    /unexpected field/,
  );
  assert.throws(
    () => readDealPatch({ version: 1, stageId }),
    /unexpected field/,
  );
  assert.throws(() => readDealPatch({ version: 1 }), /at least one/);
  assert.deepEqual(readDealPatch({ version: 1, expectedCloseDate: null }), {
    version: 1,
    changes: { expectedCloseDate: null },
  });
  assert.deepEqual(readDealStage({ version: 1, stageId }), {
    version: 1,
    stageId,
  });
});

test('parses strict versions and supported list filters', () => {
  assert.equal(readArchiveVersion({ version: '2' }), 2);
  assert.equal(readRestoreVersion({ version: 3 }), 3);
  for (const badVersion of [0, -1, 1.5, '1', 2_147_483_648]) {
    assert.throws(() => readVersion(badVersion), /positive integer/);
  }
  assert.throws(
    () => readArchiveVersion({ version: ['1', '2'] }),
    /positive integer/,
  );
  assert.throws(
    () => readRestoreVersion({ version: 1, archive: false }),
    /unexpected field/,
  );
  assert.deepEqual(
    readDealQuery({
      stageId,
      archived: 'true',
      q: ' 100% ',
      status: 'WON',
      currency: 'USD',
    }),
    {
      archived: true,
      stageId,
      q: '100%',
      status: 'WON',
      currency: 'USD',
    },
  );
  assert.throws(() => readDealQuery({ status: 'NEW' }), /valid deal status/);
});
