import { Module, type DynamicModule } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { CopilotModule } from './copilot/copilot.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { DatabaseModule } from './database.module.js';
import type { ApiEnvironment } from './environment.js';
import { HealthController } from './health.controller.js';
import { HistoryModule } from './history/history.module.js';
import { OrganizationsModule } from './organizations/organizations.module.js';
import { ReportingModule } from './reporting/reporting.module.js';
import { WorkModule } from './work/work.module.js';
import { SalesModule } from './sales/sales.module.js';

@Module({
  controllers: [HealthController],
  imports: [
    AuthModule,
    OrganizationsModule,
    ReportingModule,
    HistoryModule,
    CustomersModule,
    WorkModule,
    SalesModule,
    CopilotModule,
  ],
})
export class AppModule {
  static configure(environment: ApiEnvironment): DynamicModule {
    return {
      module: AppModule,
      imports: [DatabaseModule.configure(environment)],
    };
  }
}
