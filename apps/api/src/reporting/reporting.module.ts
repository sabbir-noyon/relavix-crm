import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { OrganizationAccess } from '../organizations/organization-access.js';
import { ReportingController } from './reporting.controller.js';
import { ReportingService } from './reporting.service.js';

@Module({
  imports: [AuthModule],
  controllers: [ReportingController],
  providers: [OrganizationAccess, ReportingService],
})
export class ReportingModule {}
