import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { OrganizationAccess } from '../organizations/organization-access.js';
import { WorkModule } from '../work/work.module.js';
import { readCopilotConfiguration } from './copilot-config.js';
import { CopilotController } from './copilot.controller.js';
import { COPILOT_CONFIGURATION, CopilotService } from './copilot.service.js';

@Module({
  imports: [AuthModule, WorkModule],
  controllers: [CopilotController],
  providers: [
    OrganizationAccess,
    CopilotService,
    {
      provide: COPILOT_CONFIGURATION,
      useFactory: () => readCopilotConfiguration(process.env),
    },
  ],
})
export class CopilotModule {}
