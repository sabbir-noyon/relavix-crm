import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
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
import {
  readDealCreate,
  readDealPatch,
  readDealQuery,
  readDealStage,
} from './deal-input.js';
import { DealsService } from './deals.service.js';
import { PipelineService } from './pipeline.service.js';
import { readArchiveVersion, readRestoreVersion } from './sales-input.js';
import {
  ApiDealArchive,
  ApiDealCreate,
  ApiDealList,
  ApiDealMove,
  ApiDealRecord,
  ApiDealRestore,
  ApiDealUpdate,
  ApiSalesPipeline,
} from './sales-openapi.js';

function readOrganizationId(value: unknown) {
  return readCustomerId(value, 'Organization ID');
}

function readScope(organizationId: string, id: string) {
  return {
    organizationId: readOrganizationId(organizationId),
    id: readCustomerId(id, 'Deal ID'),
  };
}

@ApiTags('Sales pipeline and deals')
@ApiParam({
  name: 'organizationId',
  schema: { type: 'string', format: 'uuid' },
})
@Controller('organizations/:organizationId')
@UseGuards(SessionGuard)
export class SalesController {
  constructor(
    @Inject(DealsService) private readonly deals: DealsService,
    @Inject(PipelineService) private readonly pipeline: PipelineService,
  ) {}

  @Get('pipeline')
  @ApiSalesPipeline()
  getPipeline(
    @Param('organizationId') organizationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.pipeline.get(
      readOrganizationId(organizationId),
      request.auth.userId,
    );
  }

  @Get('deals')
  @ApiDealList()
  listDeals(
    @Param('organizationId') organizationId: string,
    @Query() query: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.deals.list(
      readOrganizationId(organizationId),
      request.auth.userId,
      readDealQuery(query),
    );
  }

  @Post('deals')
  @ApiDealCreate()
  createDeal(
    @Param('organizationId') organizationId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.deals.create(
      readOrganizationId(organizationId),
      request.auth.userId,
      readDealCreate(body),
    );
  }

  @Get('deals/:id')
  @ApiDealRecord()
  getDeal(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.deals.get(readScope(organizationId, id), request.auth.userId);
  }

  @Patch('deals/:id')
  @ApiDealUpdate()
  updateDeal(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.deals.update(
      readScope(organizationId, id),
      request.auth.userId,
      readDealPatch(body),
    );
  }

  @Post('deals/:id/stage')
  @HttpCode(200)
  @ApiDealMove()
  moveDeal(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const { stageId, version } = readDealStage(body);
    return this.deals.moveStage(
      readScope(organizationId, id),
      request.auth.userId,
      stageId,
      version,
    );
  }

  @Delete('deals/:id')
  @HttpCode(204)
  @ApiDealArchive()
  async archiveDeal(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @Query() query: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.deals.setArchived(
      readScope(organizationId, id),
      request.auth.userId,
      readArchiveVersion(query),
      true,
    );
  }

  @Post('deals/:id/restore')
  @HttpCode(200)
  @ApiDealRestore()
  restoreDeal(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.deals.setArchived(
      readScope(organizationId, id),
      request.auth.userId,
      readRestoreVersion(body),
      false,
    );
  }
}
