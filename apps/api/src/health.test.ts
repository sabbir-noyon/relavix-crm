import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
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

  const app = module.createNestApplication({ logger: false });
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
});
