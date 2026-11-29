import type { IncomingMessage } from 'node:http';
import {
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { SessionService, type SessionContext } from './session.service.js';

export type AuthenticatedRequest = IncomingMessage & { auth: SessionContext };

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    request.auth = await this.sessions.authenticate(
      this.sessions.readToken(request.headers.cookie),
    );
    return true;
  }
}
