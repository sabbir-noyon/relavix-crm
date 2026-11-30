import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { OrganizationAccess } from '../organizations/organization-access.js';
import { DealsService } from './deals.service.js';
import { PipelineService } from './pipeline.service.js';
import { SalesController } from './sales.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [SalesController],
  providers: [OrganizationAccess, DealsService, PipelineService],
})
export class SalesModule {}
