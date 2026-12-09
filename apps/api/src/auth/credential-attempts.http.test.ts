import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Test } from '@nestjs/testing';
import { configureApp } from '../configure-app.js';
import { LOCAL_APP_ORIGIN } from '../environment.js';
import { AuthModule } from './auth.module.js';
import { AuthService } from './auth.service.js';
import { SessionService } from './session.service.js';

test('signup and login share a normalized attempt budget tied to the socket', async (context) => {
  let credentialCalls = 0;
  const authenticate = () => {
    credentialCalls += 1;
    return { token: 'fixture', view: {} };
  };
  const module = await Test.createTestingModule({ imports: [AuthModule] })
    .overrideProvider(AuthService)
    .useValue({ signup: authenticate, login: authenticate })
    .overrideProvider(SessionService)
    .useValue({
      readToken: () => undefined,
      cookie: () => 'relavix_session=; Path=/; HttpOnly',
    })
    .compile();
  const app = module.createNestApplication<NestExpressApplication>({
    logger: false,
  });
  context.after(() => app.close());
  configureApp(app, { appOrigin: LOCAL_APP_ORIGIN });
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();

  const password = 'Synthetic account passphrase';
  async function attempt(
    route: string,
    body: object,
    address: number,
    expected: number,
  ) {
    const response = await fetch(`${base}/api/auth/${route}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: LOCAL_APP_ORIGIN,
        'X-Forwarded-For': `192.0.2.${address}`,
        'X-Relavix-Request': '1',
      },
      body: JSON.stringify(body),
    });
    await response.text();
    assert.equal(response.status, expected);
  }

  await attempt(
    'signup',
    {
      email: 'Operator@Example.test',
      password,
      displayName: 'Operator',
      organizationName: 'Regional Sales',
    },
    1,
    201,
  );
  for (let address = 2; address <= 8; address += 1) {
    await attempt(
      'login',
      { email: 'operator@example.test', password },
      address,
      200,
    );
  }
  await attempt('login', { email: 'OPERATOR@example.test', password }, 9, 429);
  assert.equal(credentialCalls, 8);
});
