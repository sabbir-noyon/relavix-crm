import { afterEach, expect, test, vi } from 'vitest';
import { readInvitations, readTeam } from './organizations-api';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('loads the first roster page over the organization path without a cursor', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json([]));
  vi.stubGlobal('fetch', fetch);
  const { signal } = new AbortController();

  await expect(readTeam('org-id', null, signal)).resolves.toEqual([]);

  expect(fetch).toHaveBeenCalledWith(
    '/api/organizations/org-id/members',
    expect.objectContaining({ method: 'GET', signal }),
  );
});

test('sends the last invitation id as the next page cursor', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json([]));
  vi.stubGlobal('fetch', fetch);
  const { signal } = new AbortController();
  const cursorId = '96bb7f74-f6a4-4367-ae12-03237e3e39fb';

  await expect(readInvitations('org-id', cursorId, signal)).resolves.toEqual(
    [],
  );

  expect(fetch).toHaveBeenCalledWith(
    `/api/organizations/org-id/invitations?after=${cursorId}`,
    expect.objectContaining({ method: 'GET', signal }),
  );
});
