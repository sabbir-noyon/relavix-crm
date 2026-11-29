import { afterEach, expect, test, vi } from 'vitest';
import { ApiError, apiRequest } from './api';
import { readSession } from './session-api';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('reads session over the same origin without a change marker', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
  vi.stubGlobal('fetch', fetch);
  const { signal } = new AbortController();

  await expect(readSession(signal)).resolves.toBeNull();
  expect(fetch).toHaveBeenCalledWith(
    '/api/auth/session',
    expect.objectContaining({
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal,
    }),
  );
});

test('marks a change request and handles an empty response', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetch);

  await expect(
    apiRequest<void>('/organizations/example/members/membership', {
      method: 'DELETE',
    }),
  ).resolves.toBeUndefined();
  expect(fetch).toHaveBeenCalledWith(
    '/api/organizations/example/members/membership',
    expect.objectContaining({
      method: 'DELETE',
      headers: { Accept: 'application/json', 'X-Relavix-Request': '1' },
    }),
  );
});

test('sends a JSON change request and exposes a typed API status only', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(new Response('internal detail', { status: 403 }));
  vi.stubGlobal('fetch', fetch);

  const request = apiRequest('/auth/profile', {
    method: 'PATCH',
    body: { displayName: 'Alex' },
  });
  await expect(request).rejects.toBeInstanceOf(ApiError);
  await expect(request).rejects.toMatchObject({
    status: 403,
    message: 'The request did not succeed.',
  });
  expect(fetch).toHaveBeenCalledWith(
    '/api/auth/profile',
    expect.objectContaining({
      body: '{"displayName":"Alex"}',
      headers: {
        Accept: 'application/json',
        'X-Relavix-Request': '1',
        'Content-Type': 'application/json',
      },
    }),
  );
});
