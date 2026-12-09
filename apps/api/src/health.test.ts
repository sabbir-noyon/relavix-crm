import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { Test } from '@nestjs/testing';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';
import { DatabaseService } from './database.service.js';
import { LOCAL_APP_ORIGIN } from './environment.js';

test('service health and OpenAPI routes over HTTP', async (context) => {
  let databaseError: Error | undefined;
  let pingCount = 0;
  const module = await Test.createTestingModule({
    imports: [
      AppModule.configure({
        databaseUrl: 'postgresql://127.0.0.1/relavix_crm_test',
        port: 0,
        appOrigin: LOCAL_APP_ORIGIN,
        cookieSecure: false,
      }),
    ],
  })
    .overrideProvider(DatabaseService)
    .useValue({
      ping: async () => {
        pingCount += 1;
        if (databaseError) throw databaseError;
      },
    })
    .compile();

  const app = module.createNestApplication<NestExpressApplication>({
    logger: false,
  });
  context.after(async () => app.close());
  configureApp(app, { appOrigin: LOCAL_APP_ORIGIN });
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();

  await context.test(
    'reports liveness without querying PostgreSQL',
    async () => {
      const response = await fetch(`${base}/api/health`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { status: 'ok' });
      assert.equal(pingCount, 0);
    },
  );

  await context.test(
    'reports readiness when PostgreSQL is reachable',
    async () => {
      const response = await fetch(`${base}/api/ready`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { status: 'ok', database: 'up' });
      assert.equal(pingCount, 1);
    },
  );

  await context.test(
    'reports unavailable PostgreSQL without exposing driver details',
    async () => {
      databaseError = new Error('internal database error');
      const response = await fetch(`${base}/api/ready`);
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), {
        status: 'unavailable',
        database: 'down',
      });
      assert.equal(pingCount, 2);
    },
  );

  await context.test(
    'serves OpenAPI JSON for the two public probes',
    async () => {
      const response = await fetch(`${base}/api/openapi.json`);
      assert.equal(response.status, 200);
      const document: unknown = await response.json();
      assert.ok(
        document && typeof document === 'object' && 'paths' in document,
      );
      assert.ok(document.paths && typeof document.paths === 'object');
      assert.ok(Object.hasOwn(document.paths, '/api/health'));
      assert.ok(Object.hasOwn(document.paths, '/api/ready'));
    },
  );
  await context.test(
    'bounds request parsing and returns safe JSON errors',
    async () => {
      const url = `${base}/api/auth/login`;
      const headers = {
        'Content-Type': 'application/json',
        Origin: LOCAL_APP_ORIGIN,
        'X-Relavix-Request': '1',
      };
      const malformed = await fetch(url, {
        method: 'POST',
        headers,
        body: '{fictional invalid body',
      });
      assert.equal(malformed.status, 400);
      assert.deepEqual(await malformed.json(), {
        statusCode: 400,
        message: 'Request body is malformed.',
      });

      const oversized = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({ padding: 'x'.repeat(104_000) }),
      });
      assert.equal(oversized.status, 413);
      assert.deepEqual(await oversized.json(), {
        statusCode: 413,
        message: 'Request body is too large.',
      });

      const compressed = await fetch(url, {
        method: 'POST',
        headers: { ...headers, 'Content-Encoding': 'gzip' },
        body: gzipSync('{}'),
      });
      assert.equal(compressed.status, 415);
      assert.deepEqual(await compressed.json(), {
        statusCode: 415,
        message: 'Request body encoding is unsupported.',
      });
    },
  );
});
