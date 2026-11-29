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
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { normalizeEmail } from '../auth/auth-input.js';
import {
  SessionGuard,
  type AuthenticatedRequest,
} from '../auth/session.guard.js';
import { InvitationsService } from './invitations.service.js';
import { parseRole } from './organization-input.js';

@ApiTags('Invitations')
@Controller()
@UseGuards(SessionGuard)
export class InvitationsController {
  constructor(
    @Inject(InvitationsService)
    private readonly invitations: InvitationsService,
  ) {}

  @Get('organizations/:organizationId/invitations')
  @Header('Cache-Control', 'no-store')
  list(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invitations.list(organizationId, request.auth.userId);
  }

  @Post('organizations/:organizationId/invitations')
  @Header('Cache-Control', 'no-store')
  create(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Req() request: AuthenticatedRequest,
    @Body('email') email: unknown,
    @Body('role') role: unknown,
  ) {
    return this.invitations.create(
      organizationId,
      request.auth.userId,
      normalizeEmail(email),
      parseRole(role),
    );
  }

  @Delete('organizations/:organizationId/invitations/:invitationId')
  @HttpCode(204)
  revoke(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invitations.revoke(
      organizationId,
      request.auth.userId,
      invitationId,
    );
  }

  @Post('invitations/accept')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  accept(@Req() request: AuthenticatedRequest, @Body('token') token: unknown) {
    return this.invitations.accept(request.auth.userId, token);
  }
}
