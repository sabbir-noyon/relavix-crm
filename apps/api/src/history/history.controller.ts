import type { ExecutionContext } from '@nestjs/common';
import {
  Controller,
  createParamDecorator,
  Get,
  Inject,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiParam, ApiTags } from '@nestjs/swagger';
import {
  SessionGuard,
  type AuthenticatedRequest,
} from '../auth/session.guard.js';
import { readWorkId } from '../work/work-input.js';
import { readActivityQuery, readAuditQuery } from './history-input.js';
import { ApiActivityHistory, ApiAuditHistory } from './history-openapi.js';
import { HistoryService } from './history.service.js';

const ActorId = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().auth.userId,
);

@ApiTags('Organization history')
@ApiParam({
  name: 'organizationId',
  schema: { type: 'string', format: 'uuid' },
})
@Controller('organizations/:organizationId')
@UseGuards(SessionGuard)
export class HistoryController {
  constructor(
    @Inject(HistoryService) private readonly history: HistoryService,
  ) {}

  @Get('activity')
  @ApiActivityHistory()
  activity(
    @Param('organizationId') organizationId: string,
    @ActorId() userId: string,
    @Query() query: unknown,
  ) {
    return this.history.activity(
      readWorkId(organizationId, 'Organization ID'),
      userId,
      readActivityQuery(query),
    );
  }

  @Get('audit')
  @ApiAuditHistory()
  audit(
    @Param('organizationId') organizationId: string,
    @ActorId() userId: string,
    @Query() query: unknown,
  ) {
    return this.history.audit(
      readWorkId(organizationId, 'Organization ID'),
      userId,
      readAuditQuery(query),
    );
  }
}
