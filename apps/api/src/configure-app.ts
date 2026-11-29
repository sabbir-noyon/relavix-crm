import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { ApiEnvironment } from './environment.js';
import { protectBrowserRequests } from './request-security.js';

export function configureApp(
  app: INestApplication,
  environment: Pick<ApiEnvironment, 'appOrigin'>,
): void {
  app.setGlobalPrefix('api');
  app.use('/api', protectBrowserRequests(environment.appOrigin));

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
