import { expect, test } from 'vitest';
import { type CustomerRecord } from './customer-api';
import { customerFormInput } from './customer-form-values';

const customer: CustomerRecord = {
  id: 'contact',
  organizationId: 'organization',
  name: 'Riley',
  assigneeId: 'member',
  phone: null,
  companyId: 'company',
  archivedAt: null,
  createdAt: '2026-11-29T00:00:00.000Z',
  updatedAt: '2026-11-29T00:00:00.000Z',
};

test('preserves an unchanged company relationship, including archived companies', () => {
  const form = new FormData();
  form.set('name', '  Updated contact  ');

  expect(
    customerFormInput('contacts', form, 'company', true, customer),
  ).toEqual({
    name: 'Updated contact',
    phone: null,
    email: null,
  });
  expect(
    customerFormInput('contacts', form, null, true, customer),
  ).toHaveProperty('companyId', null);
});

test('leaves member assignee choice to organization rules and defaults new leads', () => {
  const form = new FormData();
  form.set('name', 'Riley');
  form.set('assigneeId', 'a-different-member');

  const input = customerFormInput('leads', form, null, false);
  expect(input).not.toHaveProperty('assigneeId');
  expect(input.status).toBe('NEW');
});
