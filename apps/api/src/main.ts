import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';
import { API_HOST, loadEnvironment } from './environment.js';

const environment = loadEnvironment();
const app = await NestFactory.create(AppModule.configure(environment));
configureApp(app, environment);
app.enableShutdownHooks();
await app.listen(environment.port, API_HOST);
