import { Module, type DynamicModule } from '@nestjs/common';
import { DatabaseModule } from './database.module.js';
import type { ApiEnvironment } from './environment.js';
import { HealthController } from './health.controller.js';

@Module({
  controllers: [HealthController],
})
export class AppModule {
  static configure(environment: ApiEnvironment): DynamicModule {
    return {
      module: AppModule,
      imports: [DatabaseModule.configure(environment)],
    };
  }
}
