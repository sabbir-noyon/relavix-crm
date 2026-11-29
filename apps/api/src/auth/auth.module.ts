import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { CredentialAttemptsService } from './credential-attempts.service.js';
import { PasswordService } from './password.service.js';
import { SessionGuard } from './session.guard.js';
import { SessionService } from './session.service.js';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    CredentialAttemptsService,
    PasswordService,
    SessionGuard,
    SessionService,
  ],
  exports: [SessionGuard, SessionService],
})
export class AuthModule {}
