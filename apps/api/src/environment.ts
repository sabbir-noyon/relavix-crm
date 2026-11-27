import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

export const API_HOST = '127.0.0.1';
export const API_ENVIRONMENT = Symbol('API_ENVIRONMENT');

export interface ApiEnvironment {
  databaseUrl: string;
  port: number;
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

  return { databaseUrl, port };
}

export function loadEnvironment(): ApiEnvironment {
  config({
    path: fileURLToPath(new URL('../../../.env', import.meta.url)),
    quiet: true,
  });
  return validateEnvironment(process.env);
}
