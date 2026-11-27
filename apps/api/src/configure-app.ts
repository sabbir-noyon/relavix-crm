import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');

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
