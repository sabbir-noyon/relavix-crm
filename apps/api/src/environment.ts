import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

export const API_HOST = '127.0.0.1';
export const API_ENVIRONMENT = Symbol('API_ENVIRONMENT');
export const LOCAL_APP_ORIGIN = 'http://127.0.0.1:43100';

export interface ApiEnvironment {
  databaseUrl: string;
  databaseConnectTimeoutMs?: number;
  port: number;
  appOrigin: string;
  cookieSecure: boolean;
}

export function validateEnvironment(env: NodeJS.ProcessEnv): ApiEnvironment {
  const databaseUrl = env.DATABASE_URL;
  const parsedUrl = databaseUrl && URL.parse(databaseUrl);

  if (
    !databaseUrl ||
    !parsedUrl ||
    !['postgres:', 'postgresql:'].includes(parsedUrl.protocol) ||
    !parsedUrl.hostname ||
    parsedUrl.pathname.length < 2
  ) {
    throw new Error(
      'DATABASE_URL must be a PostgreSQL URL with a host and database name.',
    );
  }

  const portValue = env.API_PORT ?? '43101';
  const port = Number(portValue);
  if (!/^\d+$/.test(portValue) || port < 1 || port > 65535) {
    throw new Error('API_PORT must be an integer between 1 and 65535.');
  }

  const appOrigin = env.APP_ORIGIN ?? LOCAL_APP_ORIGIN;
  const origin = URL.parse(appOrigin);
  const loopbackOrigins = ['127.0.0.1', 'localhost', '[::1]'];
  const cookieSecure = origin?.protocol === 'https:';
  if (
    !origin ||
    origin.origin !== appOrigin ||
    (!cookieSecure &&
      (origin.protocol !== 'http:' ||
        !loopbackOrigins.includes(origin.hostname) ||
        env.NODE_ENV === 'production'))
  ) {
    throw new Error(
      'APP_ORIGIN must be an exact HTTPS origin or a development loopback HTTP origin.',
    );
  }

  return { databaseUrl, port, appOrigin, cookieSecure };
}

export function loadEnvironment(): ApiEnvironment {
  config({
    path: fileURLToPath(new URL('../../../.env', import.meta.url)),
    quiet: true,
  });
  return validateEnvironment(process.env);
}
