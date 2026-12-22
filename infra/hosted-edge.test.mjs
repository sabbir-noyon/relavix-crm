import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { once } from 'node:events';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createHostedEdge, validateNeonRuntimeUrl } from './hosted-edge.mjs';

const username = 'fixture-reviewer';
const password = 'fixture-password-unused';
const authorization =
  'Basic ' + Buffer.from(username + ':' + password).toString('base64');
const protectedHeaders = { authorization };

async function getPort(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

function send(port, path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const client = request(
      { host: '127.0.0.1', port, path, method, headers },
      (response) => {
        response.setEncoding('utf8');
        let text = '';
        response.on('data', (chunk) => {
          text += chunk;
        });
        response.on('error', reject);
        response.on('end', () => {
          resolve({
            status: response.statusCode,
            headers: response.headers,
            text,
          });
        });
      },
    );
    client.on('error', reject);
    client.end(body);
  });
}

test('hosted edge rejects absent, weak or malformed reviewer configuration', () => {
  for (const [user, pass] of [
    [undefined, password],
    ['invalid:name', password],
    [username, undefined],
    [username, 'short'],
  ]) {
    assert.throws(
      () => createHostedEdge({ username: user, password: pass }),
      /reviewer/,
    );
  }
});

test('hosted edge gates the SPA and API, forwards headers and exposes only liveness', async (t) => {
  const webRoot = await mkdtemp(join(tmpdir(), 'relavix-edge-'));
  const index = join(webRoot, 'index.html');
  const notices = join(webRoot, 'THIRD_PARTY_LICENSES.md');
  await writeFile(index, 'fixture-SPA');
  await writeFile(notices, 'fixture-notices');
  t.after(async () => {
    await unlink(index);
    await unlink(notices);
    await rmdir(webRoot);
  });

  const upstreamRequests = [];
  const upstream = createServer((incoming, outgoing) => {
    upstreamRequests.push(incoming.url);
    if (incoming.url === '/api/health') {
      outgoing.writeHead(200, { 'Content-Type': 'application/json' });
      outgoing.end('{"status":"ok"}');
      return;
    }
    if (incoming.url === '/api/ready') {
      outgoing.writeHead(503, { 'Content-Type': 'application/json' });
      outgoing.end('{"status":"not_ready"}');
      return;
    }
    if (incoming.url === '/api/auth/login?source=test') {
      incoming.setEncoding('utf8');
      let text = '';
      incoming.on('data', (chunk) => {
        text += chunk;
      });
      incoming.on('end', () => {
        outgoing.writeHead(200, {
          'Content-Type': 'application/json',
          'Set-Cookie': [
            'session=fixture; Secure; HttpOnly',
            'example=fixture; Secure',
          ],
        });
        outgoing.end(JSON.stringify({ headers: incoming.headers, text }));
      });
      return;
    }
    outgoing.writeHead(404);
    outgoing.end('API fixture');
  });
  const apiPort = await getPort(upstream);
  t.after(() => upstream.close());

  const edge = createHostedEdge({ apiPort, webRoot, username, password });
  const port = await getPort(edge);
  t.after(() => edge.close());

  const health = await send(port, '/api/health');
  assert.equal(health.status, 200);
  assert.deepEqual(JSON.parse(health.text), { status: 'ok' });
  const head = await send(port, '/api/health', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.text, '');
  assert.equal(
    (await send(port, '/api/health', { method: 'POST' })).status,
    401,
  );
  assert.equal(
    (
      await send(port, '/api/health', {
        headers: { 'content-length': 1 },
        body: 'x',
      })
    ).status,
    400,
  );
  assert.deepEqual(upstreamRequests, ['/api/health', '/api/health']);

  for (const path of [
    '/',
    '/deals/fixture',
    '/api/ready',
    '/api/health?probe=1',
    '/api/health/',
    '/api/auth/session',
    '/THIRD_PARTY_LICENSES.md',
  ]) {
    const denied = await send(port, path);
    assert.equal(denied.status, 401, path);
    assert.match(denied.headers['www-authenticate'], /^Basic /);
  }
  assert.equal(
    (
      await send(port, '/', {
        headers: { authorization: 'Basic aW52YWxpZA==' },
      })
    ).status,
    401,
  );

  const get = (path) => send(port, path, { headers: protectedHeaders });
  assert.equal((await get('/deals/fixture')).text, 'fixture-SPA');
  assert.equal((await get('/THIRD_PARTY_LICENSES.md')).text, 'fixture-notices');
  assert.equal((await get('/assets/missing.js')).status, 404);
  assert.equal((await get('/api/ready')).status, 503);
  assert.equal((await get('/api/unknown')).text, 'API fixture');
  for (const path of [
    '/api//auth/signup',
    '/api/%61uth/signup',
    '/api/auth/../auth/signup',
    '/.env',
  ]) {
    assert.equal((await get(path)).status, 400, path);
  }
  for (const path of [
    '/api/auth/signup',
    '/API/AUTH/SIGNUP/',
    '/api/auth/signup?untrusted=1',
  ]) {
    assert.equal(
      (await send(port, path, { method: 'POST', headers: protectedHeaders }))
        .status,
      403,
      path,
    );
  }
  assert.deepEqual(upstreamRequests, [
    '/api/health',
    '/api/health',
    '/api/ready',
    '/api/unknown',
  ]);

  const body = '{"fixture":true}';
  const login = await send(port, '/api/auth/login?source=test', {
    method: 'POST',
    headers: {
      ...protectedHeaders,
      'Content-Length': Buffer.byteLength(body),
      'Content-Type': 'application/json',
      Cookie: 'session=existing-fixture',
      Origin: 'https://fixture.invalid',
      'X-Relavix-Request': '1',
      'X-Forwarded-For': '192.0.2.10',
      Forwarded: 'for=192.0.2.10',
    },
    body,
  });
  assert.equal(login.status, 200);
  assert.deepEqual(login.headers['set-cookie'], [
    'session=fixture; Secure; HttpOnly',
    'example=fixture; Secure',
  ]);
  assert.equal(login.headers['cache-control'], 'no-store');
  const received = JSON.parse(login.text);
  assert.equal(received.text, body);
  assert.equal(received.headers.cookie, 'session=existing-fixture');
  assert.equal(received.headers.origin, 'https://fixture.invalid');
  assert.equal(received.headers['x-relavix-request'], '1');
  assert.equal(received.headers.authorization, undefined);
  assert.equal(received.headers.forwarded, undefined);
  assert.equal(received.headers['x-forwarded-for'], undefined);
});

test('Render runtime accepts only isolated direct TLS-verified Neon configuration', () => {
  const valid =
    'postgresql://relavix_runtime:fixture@ep-fixture.us-east-2.aws.neon.tech/relavix_crm_hosted?sslmode=verify-full';
  assert.doesNotThrow(() => validateNeonRuntimeUrl(valid));
  assert.doesNotThrow(() =>
    validateNeonRuntimeUrl(valid + '&channel_binding=require'),
  );
  for (const invalid of [
    valid.replace('ep-fixture', 'ep-fixture-pooler'),
    valid.replace('ep-fixture.us-east-2.aws.neon.tech', 'localhost'),
    valid.replace('relavix_runtime', 'relavix_migration'),
    valid.replace('relavix_crm_hosted', 'relavix_crm_owner_qa'),
    valid.replace('verify-full', 'require'),
    valid + '&sslmode=disable',
    valid + '&channel_binding=disable',
    valid + '&host=127.0.0.1',
  ]) {
    assert.throws(
      () => validateNeonRuntimeUrl(invalid),
      /certificate-verified Neon/,
    );
  }
});
