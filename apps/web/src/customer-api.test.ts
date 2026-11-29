import { afterEach, expect, test, vi } from 'vitest';
import {
  defaultCustomerFilters,
  readCustomers,
  saveCustomer,
} from './customer-api';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('keeps lead filters and cursor on the active organization route', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json([]));
  vi.stubGlobal('fetch', fetch);
  const { signal } = new AbortController();

  await readCustomers(
    'organization',
    'leads',
    {
      q: 'Web & CRM',
      archived: true,
      status: 'CONTACTED',
      companyId: 'company',
    },
    'cursor',
    signal,
  );

  expect(fetch).toHaveBeenCalledWith(
    '/api/organizations/organization/leads?q=Web+%26+CRM&archived=true&status=CONTACTED&companyId=company&after=cursor',
    expect.objectContaining({ method: 'GET', signal }),
  );
});

test('omits archive and unrelated filters from the active companies request', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json([]));
  vi.stubGlobal('fetch', fetch);

  await readCustomers(
    'organization',
    'companies',
    {
      ...defaultCustomerFilters,
      status: 'LOST',
      companyId: 'company',
    },
    null,
    new AbortController().signal,
  );

  expect(fetch).toHaveBeenCalledWith(
    '/api/organizations/organization/companies',
    expect.objectContaining({ method: 'GET' }),
  );
});

test('submits an explicit null when clearing a customer assignment', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal('fetch', fetch);

  await saveCustomer(
    'organization',
    'contacts',
    { name: 'Pat', phone: null, assigneeId: null },
    'contact',
  );

  expect(fetch).toHaveBeenCalledWith(
    '/api/organizations/organization/contacts/contact',
    expect.objectContaining({
      method: 'PATCH',
      body: '{"name":"Pat","phone":null,"assigneeId":null}',
    }),
  );
});
