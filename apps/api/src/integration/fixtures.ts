import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { DatabaseService } from '../database.service.js';
import { LOCAL_APP_ORIGIN, validateEnvironment } from '../environment.js';

export const testDatabaseUrl = process.env.RELAVIX_INTEGRATION_DATABASE_URL;
export const password = 'Synthetic account passphrase 91';

type SessionView = {
  user: { id: string; email: string; displayName: string };
  memberships: {
    organizationId: string;
    organizationName: string;
    role: string;
  }[];
  activeOrganizationId: string | null;
};

type RequestOptions = {
  cookie?: string;
  body?: object;
  origin?: string | null;
  marker?: string | null;
};

export type TestAccount = {
  cookie: string;
  email: string;
  organizationId: string;
  userId: string;
};

export function syntheticEmail(label: string) {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return `phase1-${slug}-${randomUUID()}@example.test`;
}

export async function startIntegrationApp(context: TestContext) {
  const database = testDatabaseUrl && URL.parse(testDatabaseUrl);
  if (
    !database ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(database.hostname) ||
    !['/relavix_crm_phase1_test', '/relavix_crm_ci'].includes(database.pathname)
  ) {
    throw new Error(
      'Use a dedicated Relavix integration database on loopback.',
    );
  }
  const environment = validateEnvironment({ DATABASE_URL: testDatabaseUrl });
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.configure(environment),
    {
      logger: false,
      abortOnError: false,
    },
  );
  context.after(() => app.close());
  configureApp(app, environment);
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const client = app.get(DatabaseService).client;

  async function request<T = unknown>(
    method: string,
    path: string,
    status: number | readonly number[],
    {
      cookie,
      body,
      origin = LOCAL_APP_ORIGIN,
      marker = '1',
    }: RequestOptions = {},
  ) {
    const headers = new Headers({ Accept: 'application/json' });
    if (method !== 'GET' && origin !== null) headers.set('Origin', origin);
    if (method !== 'GET' && marker !== null)
      headers.set('X-Relavix-Request', marker);
    if (cookie) headers.set('Cookie', cookie);
    if (body !== undefined) headers.set('Content-Type', 'application/json');

    const response = await fetch(`${base}/api${path}`, {
      method,
      headers,
      signal: AbortSignal.timeout(15_000),
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    if (typeof status === 'number') {
      assert.equal(response.status, status, `${method} ${path}`);
    } else {
      assert.ok(
        status.includes(response.status),
        `${method} ${path} returned ${response.status}`,
      );
    }
    const value = (await response.text()) || 'null';
    return {
      data: JSON.parse(value) as T,
      headers: response.headers,
      status: response.status,
    };
  }

  async function signup(
    label: string,
    email = syntheticEmail(label),
  ): Promise<TestAccount> {
    const account = await request<SessionView>('POST', '/auth/signup', 201, {
      body: {
        email,
        password,
        displayName: label,
        organizationName: `Synthetic ${label}`,
      },
    });
    const cookie = account.headers.get('set-cookie')?.split(';', 1)[0];
    assert.ok(cookie);
    assert.ok(account.data.activeOrganizationId);
    assert.equal(account.data.memberships.length, 1);
    assert.equal(account.data.memberships[0]?.role, 'OWNER');
    return {
      cookie,
      email,
      organizationId: account.data.activeOrganizationId,
      userId: account.data.user.id,
    };
  }

  return { request, signup, client };
}
