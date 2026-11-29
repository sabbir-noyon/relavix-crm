import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { protectBrowserRequests } from './request-security.js';

const origin = 'http://127.0.0.1:43100';

test('limits unsafe methods to the configured browser origin and marker', async (context) => {
  const policy = protectBrowserRequests(origin);
  const server = createServer((request, response) => {
    policy(request, response, () => {
      response.statusCode = 204;
      response.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const address = server.address();
  assert(address && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}`;

  const safe = await fetch(url);
  assert.equal(safe.status, 204);
  assert.equal(safe.headers.get('cache-control'), 'no-store');
  assert.equal(safe.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(safe.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(safe.headers.get('access-control-allow-origin'), null);

  const rejectedHeaders: Record<string, string>[] = [
    {},
    { Origin: origin },
    { Origin: 'null', 'X-Relavix-Request': '1' },
    { Origin: `${origin}.example.com`, 'X-Relavix-Request': '1' },
    { Origin: origin, 'X-Relavix-Request': '1, 1' },
  ];
  for (const headers of rejectedHeaders) {
    const rejected = await fetch(url, { method: 'POST', headers });
    assert.equal(rejected.status, 403);
    assert.equal(rejected.headers.get('cache-control'), 'no-store');
    await rejected.arrayBuffer();
  }
  const accepted = await fetch(url, {
    method: 'PATCH',
    headers: { Origin: origin, 'X-Relavix-Request': '1' },
  });
  assert.equal(accepted.status, 204);
});
