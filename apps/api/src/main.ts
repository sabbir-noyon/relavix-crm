import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';
import { API_HOST, loadEnvironment } from './environment.js';

const environment = loadEnvironment();
const app = await NestFactory.create<NestExpressApplication>(
  AppModule.configure(environment),
);
configureApp(app, environment);
app.enableShutdownHooks();
await app.listen(environment.port, API_HOST);
