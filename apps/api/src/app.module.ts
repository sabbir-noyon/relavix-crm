import { Module, type DynamicModule } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { DatabaseModule } from './database.module.js';
import type { ApiEnvironment } from './environment.js';
import { HealthController } from './health.controller.js';
import { OrganizationsModule } from './organizations/organizations.module.js';

@Module({
  controllers: [HealthController],
  imports: [AuthModule, OrganizationsModule],
})
export class AppModule {
  static configure(environment: ApiEnvironment): DynamicModule {
    return {
      module: AppModule,
      imports: [DatabaseModule.configure(environment)],
    };
  }
}
