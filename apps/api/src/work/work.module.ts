import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { OrganizationAccess } from '../organizations/organization-access.js';
import { WorkController } from './work.controller.js';
import { WorkService } from './work.service.js';

@Module({
  imports: [AuthModule],
  controllers: [WorkController],
  providers: [OrganizationAccess, WorkService],
  exports: [WorkService],
})
export class WorkModule {}
