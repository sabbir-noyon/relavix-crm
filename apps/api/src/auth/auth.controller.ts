import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  readActiveOrganization,
  readLogin,
  readProfile,
  readSignup,
} from './auth-input.js';
import { AuthService } from './auth.service.js';
import { CredentialAttemptsService } from './credential-attempts.service.js';
import { SessionGuard, type AuthenticatedRequest } from './session.guard.js';
import { SessionService, type SessionView } from './session.service.js';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(CredentialAttemptsService)
    private readonly attempts: CredentialAttemptsService,
  ) {}

  @Post('signup')
  async signup(
    @Body() body: unknown,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<SessionView> {
    const input = readSignup(body);
    this.attempts.consume(request.socket.remoteAddress, input.email);
    const { token, view } = await this.auth.signup(
      input,
      this.sessions.readToken(request.headers.cookie),
    );
    response.setHeader('Set-Cookie', this.sessions.cookie(token));
    return view;
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<SessionView> {
    const input = readLogin(body);
    this.attempts.consume(request.socket.remoteAddress, input.email);
    const { token, view } = await this.auth.login(
      input,
      this.sessions.readToken(request.headers.cookie),
    );
    response.setHeader('Set-Cookie', this.sessions.cookie(token));
    return view;
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    await this.sessions.revoke(this.sessions.readToken(request.headers.cookie));
    response.setHeader('Set-Cookie', this.sessions.cookie());
  }

  @Get('session')
  @UseGuards(SessionGuard)
  session(@Req() request: AuthenticatedRequest): Promise<SessionView> {
    return this.sessions.view(request.auth);
  }

  @Patch('profile')
  @UseGuards(SessionGuard)
  profile(
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ): Promise<SessionView> {
    return this.auth.updateProfile(request.auth, readProfile(body).displayName);
  }

  @Post('active-organization')
  @HttpCode(200)
  @UseGuards(SessionGuard)
  switchOrganization(
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ): Promise<SessionView> {
    return this.sessions.switchOrganization(
      request.auth,
      readActiveOrganization(body),
    );
  }
}
