import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCustomerInput, readCustomerQuery } from './customer-input.js';

const fixtureId = '67bc6413-18f5-497d-af47-33b6525b1b72';

test('validates scoped lead fields and normalizes supported values', () => {
  assert.deepEqual(
    readCustomerInput(
      'leads',
      {
        name: '  Account review  ',
        assigneeId: fixtureId.toUpperCase(),
        email: '  Sales@Example.test  ',
        notes: 'First meeting\n\tFollow up',
        status: 'CONTACTED',
      },
      'create',
    ),
    {
      name: 'Account review',
      assigneeId: fixtureId,
      email: 'sales@example.test',
      notes: 'First meeting\n\tFollow up',
      status: 'CONTACTED',
    },
  );
  assert.deepEqual(
    readCustomerInput(
      'contacts',
      { email: null, companyId: null, phone: '' },
      'update',
    ),
    {
      email: null,
      companyId: null,
      phone: null,
    },
  );
  assert.deepEqual(
    readCustomerInput('leads', { name: 'Initial contact' }, 'create'),
    { name: 'Initial contact' },
  );
});

test('rejects writable tenant internals, mismatched fields and invalid field types', () => {
  assert.throws(
    () =>
      readCustomerInput(
        'contacts',
        { name: 'Client', organizationId: fixtureId },
        'create',
      ),
    /unexpected field/,
  );
  assert.throws(
    () =>
      readCustomerInput(
        'companies',
        { name: 'Client', status: 'NEW' },
        'create',
      ),
    /unexpected field/,
  );
  assert.throws(
    () => readCustomerInput('companies', { name: ' ' }, 'create'),
    /Name is required/,
  );
  assert.throws(
    () => readCustomerInput('companies', { name: 'x'.repeat(161) }, 'create'),
    /160 characters/,
  );
  assert.throws(
    () => readCustomerInput('companies', { name: 'Client\naccount' }, 'create'),
    /160 characters/,
  );
  assert.throws(
    () => readCustomerInput('leads', { notes: 'Note\u0000' }, 'update'),
    /4000 characters/,
  );
  assert.throws(
    () => readCustomerInput('leads', { name: 'Lead', status: null }, 'create'),
    /valid lead status/,
  );
  assert.throws(() => readCustomerInput('leads', {}, 'update'), /at least one/);
});

test('accepts only absolute HTTP or HTTPS websites without credentials', () => {
  assert.deepEqual(
    readCustomerInput(
      'companies',
      { website: 'https://example.test/about' },
      'update',
    ),
    {
      website: 'https://example.test/about',
    },
  );
  for (const website of [
    'javascript:alert(1)',
    '//example.test',
    'https:example.test',
    'https://user:pass@example.test',
    'https://example.test\\about',
  ]) {
    assert.throws(
      () => readCustomerInput('companies', { website }, 'update'),
      /absolute HTTP or HTTPS/,
    );
  }
});

test('validates resource-specific list parameters and duplicate scalars', () => {
  assert.deepEqual(
    readCustomerQuery('leads', {
      archived: 'true',
      q: '  west  ',
      after: fixtureId,
      status: 'NEW',
    }),
    {
      archived: true,
      q: 'west',
      after: fixtureId,
      status: 'NEW',
    },
  );
  assert.deepEqual(
    readCustomerQuery('contacts', {
      archived: 'false',
      companyId: fixtureId.toUpperCase(),
    }),
    {
      archived: false,
      companyId: fixtureId,
    },
  );
  assert.throws(
    () => readCustomerQuery('companies', { after: 'other' }),
    /UUID/,
  );
  assert.throws(
    () => readCustomerQuery('contacts', { status: 'NEW' }),
    /unexpected field/,
  );
  assert.throws(
    () => readCustomerQuery('leads', { archived: ['false', 'true'] }),
    /true or false/,
  );
});
