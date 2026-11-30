import { afterEach, expect, test, vi } from 'vitest';
import {
  archiveSalesRecord,
  moveDealStage,
  readSalesRecords,
  restoreSalesRecord,
  saveSalesRecord,
} from './sales-api';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('preserves exact money and calendar date strings alongside edit version', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal('fetch', fetch);
  await saveSalesRecord(
    'organization',
    'deals',
    {
      title: 'Example deal',
      value: '999999999999.99',
      currency: 'USD',
      expectedCloseDate: '2027-01-02',
    },
    { id: 'record', version: 7 },
  );
  expect(fetch).toHaveBeenCalledWith(
    '/api/organizations/organization/deals/record',
    expect.objectContaining({
      method: 'PATCH',
      body: '{"title":"Example deal","value":"999999999999.99","currency":"USD","expectedCloseDate":"2027-01-02","version":7}',
    }),
  );
});

test('uses the correct version contract for archive, restore and stage changes', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json({}));
  vi.stubGlobal('fetch', fetch);
  const record = { id: 'record', version: 3 };
  await archiveSalesRecord('organization', 'tasks', record);
  await restoreSalesRecord('organization', 'tasks', record);
  await moveDealStage('organization', record, 'qualified');
  expect(fetch).toHaveBeenNthCalledWith(
    1,
    '/api/organizations/organization/tasks/record?version=3',
    expect.objectContaining({ method: 'DELETE' }),
  );
  expect(fetch).toHaveBeenNthCalledWith(
    2,
    '/api/organizations/organization/tasks/record/restore',
    expect.objectContaining({ method: 'POST', body: '{"version":3}' }),
  );
  expect(fetch).toHaveBeenNthCalledWith(
    3,
    '/api/organizations/organization/deals/record/stage',
    expect.objectContaining({
      method: 'POST',
      body: '{"stageId":"qualified","version":3}',
    }),
  );
});

test('sends only tenant-scoped supported filters and cursor for a task list', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json([]));
  vi.stubGlobal('fetch', fetch);
  await readSalesRecords(
    'organization',
    'tasks',
    {
      q: 'follow up',
      priority: 'HIGH',
      dueBefore: '2027-02-01',
      archived: true,
      currency: 'USD',
    },
    'cursor',
    new AbortController().signal,
  );
  expect(fetch).toHaveBeenCalledWith(
    '/api/organizations/organization/tasks?q=follow+up&priority=HIGH&dueBefore=2027-02-01&archived=true&after=cursor',
    expect.objectContaining({ method: 'GET' }),
  );
});
