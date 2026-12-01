import {
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { DatabaseService } from '../database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { appendAuditEvent } from '../history/audit-events.js';
import type { readLogin, readSignup } from './auth-input.js';
import { PasswordService } from './password.service.js';
import {
  SessionService,
  type SessionContext,
  type SessionView,
} from './session.service.js';

interface IssuedSession {
  token: string;
  view: SessionView;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(PasswordService) private readonly passwords: PasswordService,
  ) {}

  async signup(
    input: ReturnType<typeof readSignup>,
    previousToken: string | undefined,
  ): Promise<IssuedSession> {
    const passwordHash = await this.passwords.hash(input.password);

    return this.database.client.$transaction(async (db) => {
      const user = await db.user
        .create({
          data: {
            email: input.email,
            displayName: input.displayName,
            passwordHash,
          },
          select: { id: true },
        })
        .catch((error: unknown) => {
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
          ) {
            throw new ConflictException(
              'An account could not be created with that email.',
            );
          }
          throw error;
        });
      const organization = await db.organization.create({
        data: {
          name: input.organizationName,
          memberships: { create: { userId: user.id, role: 'OWNER' } },
        },
        select: { id: true },
      });
      await appendAuditEvent(db, {
        organizationId: organization.id,
        actorId: user.id,
        entityId: organization.id,
        action: 'ORGANIZATION_CREATED',
      });
      const { token, auth } = await this.sessions.issue(
        db,
        user.id,
        previousToken,
        organization.id,
      );
      return { token, view: await this.sessions.view(auth, db) };
    });
  }

  async login(
    input: ReturnType<typeof readLogin>,
    previousToken: string | undefined,
  ): Promise<IssuedSession> {
    const user = await this.database.client.user.findUnique({
      where: { email: input.email },
      select: { id: true, passwordHash: true },
    });
    const matches = await this.passwords.verify(
      input.password,
      user?.passwordHash,
    );
    if (!matches || !user)
      throw new UnauthorizedException('Email or password is incorrect.');

    return this.database.client.$transaction(async (db) => {
      const { token, auth } = await this.sessions.issue(
        db,
        user.id,
        previousToken,
        null,
      );
      return { token, view: await this.sessions.view(auth, db) };
    });
  }

  async updateProfile(
    auth: SessionContext,
    displayName: string,
  ): Promise<SessionView> {
    return this.database.client.$transaction(async (db) => {
      const view = await this.sessions.view(auth, db);
      const user = await db.user.update({
        where: { id: auth.userId },
        data: { displayName },
        select: { id: true, email: true, displayName: true },
      });
      return { ...view, user };
    });
  }
}
