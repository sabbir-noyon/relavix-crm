import { afterEach, expect, test, vi } from 'vitest';
import { getReadiness } from './readiness';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('checks readiness at the same origin with the provided cancellation signal', async () => {
  const { signal } = new AbortController();
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(Response.json({ status: 'ok', database: 'up' }));
  vi.stubGlobal('fetch', fetch);

  await expect(getReadiness(signal)).resolves.toEqual({
    status: 'ok',
    database: 'up',
  });
  expect(fetch).toHaveBeenCalledWith('/api/ready', {
    signal,
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
});

test('reports the database as unavailable when the API returns a recognized 503', async () => {
  const { signal } = new AbortController();
  const body = { status: 'unavailable', database: 'down' };
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json(body, { status: 503 })),
  );

  await expect(getReadiness(signal)).resolves.toEqual(body);
});

test('rejects inconsistent readiness status codes and response bodies', async () => {
  const { signal } = new AbortController();
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(Response.json({ status: 'ok', database: 'down' })),
  );

  await expect(getReadiness(signal)).rejects.toThrow(
    'Unexpected API readiness response.',
  );
});

test('rejects an upstream failure without displaying its response body', async () => {
  const { signal } = new AbortController();
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response('upstream error', { status: 502 })),
  );

  await expect(getReadiness(signal)).rejects.toThrow(
    'Could not check the API.',
  );
});
