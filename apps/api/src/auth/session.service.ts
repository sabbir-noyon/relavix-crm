import { randomUUID } from 'node:crypto';
import {
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { DatabaseService } from '../database.service.js';
import { API_ENVIRONMENT, type ApiEnvironment } from '../environment.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { MembershipRole } from '../generated/prisma/enums.js';
import {
  hashSessionToken,
  issueSessionToken,
  readSessionToken,
  SESSION_LIFETIME_SECONDS,
  sessionCookie,
} from './session-cookie.js';

export interface SessionContext {
  userId: string;
  sessionId: string;
  scopeRevision: string;
}

export interface SessionView {
  user: { id: string; email: string; displayName: string };
  memberships: {
    membershipId: string;
    organizationId: string;
    organizationName: string;
    role: MembershipRole;
  }[];
  activeOrganizationId: string | null;
}

const sessionSelect = {
  activeOrganizationId: true,
  user: {
    select: {
      id: true,
      email: true,
      displayName: true,
      memberships: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          organizationId: true,
          role: true,
          organization: { select: { name: true } },
        },
      },
    },
  },
} satisfies Prisma.AuthSessionSelect;

function activeSession({
  sessionId,
  userId,
}: SessionContext): Prisma.AuthSessionWhereInput {
  return { id: sessionId, userId, expiresAt: { gt: new Date() } };
}

@Injectable()
export class SessionService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(API_ENVIRONMENT) private readonly environment: ApiEnvironment,
  ) {}

  readToken(cookieHeader: string | undefined): string | undefined {
    return readSessionToken(cookieHeader, this.environment.cookieSecure);
  }

  cookie(token?: string): string {
    return sessionCookie(token, this.environment.cookieSecure);
  }

  async authenticate(token: string | undefined): Promise<SessionContext> {
    if (!token) throw new UnauthorizedException('Sign in to continue.');

    const session = await this.database.client.authSession.findUnique({
      where: {
        tokenHash: hashSessionToken(token),
        expiresAt: { gt: new Date() },
      },
      select: { id: true, userId: true, scopeRevision: true },
    });
    if (!session) throw new UnauthorizedException('Sign in to continue.');
    return {
      sessionId: session.id,
      userId: session.userId,
      scopeRevision: session.scopeRevision,
    };
  }

  async revoke(
    token: string | undefined,
    db: Prisma.TransactionClient = this.database.client,
  ): Promise<void> {
    if (token)
      await db.authSession.deleteMany({
        where: { tokenHash: hashSessionToken(token) },
      });
  }

  async issue(
    db: Prisma.TransactionClient,
    userId: string,
    previousToken: string | undefined,
    activeOrganizationId: string | null,
  ): Promise<{ token: string; auth: SessionContext }> {
    await this.revoke(previousToken, db);

    const now = Date.now();
    const { token, tokenHash } = issueSessionToken();
    const session = await db.authSession.create({
      data: {
        userId,
        tokenHash,
        activeOrganizationId,
        createdAt: new Date(now),
        expiresAt: new Date(now + SESSION_LIFETIME_SECONDS * 1000),
      },
      select: { id: true, scopeRevision: true },
    });
    return {
      token,
      auth: {
        userId,
        sessionId: session.id,
        scopeRevision: session.scopeRevision,
      },
    };
  }

  async view(
    auth: SessionContext,
    db: Prisma.TransactionClient = this.database.client,
  ): Promise<SessionView> {
    const session = await db.authSession.findFirst({
      where: activeSession(auth),
      select: sessionSelect,
    });
    if (!session) throw new UnauthorizedException('Sign in to continue.');

    const { memberships, ...user } = session.user;
    const selectedMembership = memberships.find(
      ({ organizationId }) => organizationId === session.activeOrganizationId,
    );

    return {
      user,
      memberships: memberships.map(
        ({ id, organizationId, organization, role }) => ({
          membershipId: id,
          organizationId,
          organizationName: organization.name,
          role,
        }),
      ),
      activeOrganizationId:
        (selectedMembership ?? memberships[0])?.organizationId ?? null,
    };
  }

  async switchOrganization(
    auth: SessionContext,
    organizationId: string,
  ): Promise<SessionView> {
    return this.database.client.$transaction(async (db) => {
      const membership = {
        where: {
          organizationId_userId: { organizationId, userId: auth.userId },
        },
        select: { id: true },
      } satisfies Prisma.MembershipFindUniqueArgs;
      if (!(await db.membership.findUnique(membership))) {
        throw new NotFoundException('Organization not found.');
      }

      await db.$queryRaw`SELECT id FROM organizations WHERE id = ${organizationId}::uuid FOR UPDATE`;
      if (!(await db.membership.findUnique(membership))) {
        throw new NotFoundException('Organization not found.');
      }

      const updated = await db.authSession.updateMany({
        where: activeSession(auth),
        data: {
          activeOrganizationId: organizationId,
          scopeRevision: randomUUID(),
        },
      });
      if (updated.count === 0)
        throw new UnauthorizedException('Sign in to continue.');
      return this.view(auth, db);
    });
  }
}
