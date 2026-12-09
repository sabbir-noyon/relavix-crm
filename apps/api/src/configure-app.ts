import type { IncomingMessage, ServerResponse } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { ApiEnvironment } from './environment.js';
import { protectBrowserRequests } from './request-security.js';

export function configureApp(
  app: NestExpressApplication,
  environment: Pick<ApiEnvironment, 'appOrigin'>,
): void {
  app.setGlobalPrefix('api');
  app.use('/api', protectBrowserRequests(environment.appOrigin));
  app.useBodyParser('json', { limit: '100kb', inflate: false });
  app.useBodyParser('urlencoded', {
    limit: '100kb',
    inflate: false,
    extended: true,
  });
  app.use(handleBodyParsingError);

  const specification = new DocumentBuilder()
    .setTitle('Relavix CRM API')
    .setVersion('0.1.0')
    .build();

  SwaggerModule.setup(
    'api/openapi',
    app,
    () => SwaggerModule.createDocument(app, specification),
    {
      ui: false,
      raw: ['json'],
      jsonDocumentUrl: 'api/openapi.json',
    },
  );
}

function handleBodyParsingError(
  error: unknown,
  _request: IncomingMessage,
  response: ServerResponse,
  next: (error: unknown) => void,
) {
  const type =
    error && typeof error === 'object' && 'type' in error
      ? error.type
      : undefined;
  const messages = {
    'entity.parse.failed': [400, 'Request body is malformed.'],
    'entity.too.large': [413, 'Request body is too large.'],
    'encoding.unsupported': [415, 'Request body encoding is unsupported.'],
    'charset.unsupported': [415, 'Request body encoding is unsupported.'],
    'parameters.too.many': [413, 'Request body is too large.'],
    'querystring.parse.rangeError': [400, 'Request body is malformed.'],
  } as const;
  const failure = Object.entries(messages).find(([code]) => code === type)?.[1];
  if (!failure) {
    next(error);
    return;
  }
  const [statusCode, message] = failure;
  response.statusCode = statusCode;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(JSON.stringify({ statusCode, message }));
}
