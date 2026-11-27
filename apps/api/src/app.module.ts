import { Module, type DynamicModule } from '@nestjs/common';
import { DatabaseService } from './database.service.js';
import { API_ENVIRONMENT, type ApiEnvironment } from './environment.js';
import { HealthController } from './health.controller.js';

@Module({
  controllers: [HealthController],
  providers: [DatabaseService],
})
export class AppModule {
  static configure(environment: ApiEnvironment): DynamicModule {
    return {
      module: AppModule,
      providers: [{ provide: API_ENVIRONMENT, useValue: environment }],
    };
  }
}
