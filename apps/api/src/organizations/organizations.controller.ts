import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import { normalizeOrganizationName } from '../auth/auth-input.js';
import {
  SessionGuard,
  type AuthenticatedRequest,
} from '../auth/session.guard.js';
import { parseRole } from './organization-input.js';
import { OrganizationsService } from './organizations.service.js';

@ApiTags('Organizations')
@Controller('organizations/:organizationId')
@UseGuards(SessionGuard)
export class OrganizationsController {
  constructor(
    @Inject(OrganizationsService)
    private readonly organizations: OrganizationsService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getOrganization(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.organizations.get(organizationId, request.auth.userId);
  }

  @Patch()
  renameOrganization(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Req() request: AuthenticatedRequest,
    @Body('name') name: unknown,
  ) {
    return this.organizations.rename(
      organizationId,
      request.auth.userId,
      normalizeOrganizationName(name),
    );
  }

  @Get('members')
  @Header('Cache-Control', 'no-store')
  @ApiQuery({
    name: 'after',
    required: false,
    schema: { type: 'string', format: 'uuid' },
    description: 'Last membership ID from the previous page.',
  })
  listMembers(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Req() request: AuthenticatedRequest,
    @Query('after', new ParseUUIDPipe({ optional: true })) after?: string,
  ) {
    return this.organizations.listMembers(
      organizationId,
      request.auth.userId,
      after,
    );
  }

  @Patch('members/:membershipId')
  @HttpCode(204)
  changeRole(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Req() request: AuthenticatedRequest,
    @Body('role') role: unknown,
  ) {
    return this.organizations.changeRole(
      organizationId,
      request.auth.userId,
      membershipId,
      parseRole(role),
    );
  }

  @Delete('members/:membershipId')
  @HttpCode(204)
  removeMember(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.organizations.removeMember(
      organizationId,
      request.auth.userId,
      membershipId,
    );
  }

  @Post('ownership')
  @HttpCode(204)
  transferOwnership(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body('membershipId', ParseUUIDPipe) membershipId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.organizations.transferOwnership(
      organizationId,
      request.auth.userId,
      membershipId,
    );
  }
}
