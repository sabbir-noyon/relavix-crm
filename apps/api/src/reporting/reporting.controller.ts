import {
  Controller,
  Get,
  Inject,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiParam, ApiTags } from '@nestjs/swagger';
import {
  SessionGuard,
  type AuthenticatedRequest,
} from '../auth/session.guard.js';
import { readCustomerId } from '../customers/customer-input.js';
import { readReportFilters } from './reporting-input.js';
import { ApiOverviewReport } from './reporting-openapi.js';
import { ReportingService } from './reporting.service.js';

@ApiTags('Reporting')
@ApiParam({
  name: 'organizationId',
  schema: { type: 'string', format: 'uuid' },
})
@Controller('organizations/:organizationId/reports')
@UseGuards(SessionGuard)
export class ReportingController {
  constructor(
    @Inject(ReportingService) private readonly reporting: ReportingService,
  ) {}

  @Get('overview')
  @ApiOverviewReport()
  getOverview(
    @Param('organizationId') organizationId: string,
    @Query() query: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.reporting.getOverview(
      readCustomerId(organizationId, 'Organization ID'),
      request.auth.userId,
      readReportFilters(query),
    );
  }
}
