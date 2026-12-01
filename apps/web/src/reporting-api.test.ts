import { afterEach, expect, test, vi } from 'vitest';
import { readHistory } from './history-api';
import { readOverviewReport } from './reporting-api';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('sends report date bounds and independent status filters within the organization', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal('fetch', fetch);
  const { signal } = new AbortController();

  await readOverviewReport(
    'org',
    {
      from: '2026-12-01',
      to: '2027-01-01',
      assigneeId: 'member',
      leadStatus: 'QUALIFIED',
      dealStatus: 'OPEN',
      taskStatus: 'DONE',
    },
    signal,
  );

  expect(fetch).toHaveBeenCalledWith(
    '/api/organizations/org/reports/overview?from=2026-12-01&to=2027-01-01&assigneeId=member&leadStatus=QUALIFIED&dealStatus=OPEN&taskStatus=DONE',
    expect.objectContaining({ method: 'GET', signal }),
  );
});

test('encodes activity cursors opaquely and keeps the active entity filters', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(Response.json({ items: [], nextCursor: null }));
  vi.stubGlobal('fetch', fetch);
  const { signal } = new AbortController();

  await readHistory(
    'org',
    'activity',
    { entityType: 'DEAL', entityId: 'deal' },
    'cursor+/?=',
    signal,
  );

  expect(fetch).toHaveBeenCalledWith(
    '/api/organizations/org/activity?entityType=DEAL&entityId=deal&after=cursor%2B%2F%3F%3D',
    expect.objectContaining({ method: 'GET', signal }),
  );
});

test('keeps activity-only entity filters out of audit requests', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(Response.json({ items: [], nextCursor: null }));
  vi.stubGlobal('fetch', fetch);
  const { signal } = new AbortController();

  await readHistory(
    'org',
    'audit',
    { from: '2026-12-01', entityType: 'DEAL', entityId: 'deal' },
    null,
    signal,
  );

  expect(fetch).toHaveBeenCalledWith(
    '/api/organizations/org/audit?from=2026-12-01',
    expect.objectContaining({ method: 'GET', signal }),
  );
});
