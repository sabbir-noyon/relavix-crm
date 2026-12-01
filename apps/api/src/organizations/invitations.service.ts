import { createHash, randomBytes } from 'node:crypto';
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { MembershipRole } from '../generated/prisma/enums.js';
import { appendAuditEvent } from '../history/audit-events.js';
import { lockOrganization, OrganizationAccess } from './organization-access.js';
import {
  requireManager,
  requireRoleManagement,
} from './organization-policy.js';

const invitationListLimit = 50;
const invitationLifetime = 48 * 60 * 60 * 1000;
const invitationTokenPattern = /^[A-Za-z0-9_-]{43}$/u;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class InvitationsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(OrganizationAccess) private readonly access: OrganizationAccess,
  ) {}

  async list(organizationId: string, userId: string, after?: string) {
    return this.access.read(
      organizationId,
      userId,
      async (transaction, actor) => {
        requireManager(actor.role);
        const anchor = after
          ? await transaction.invitation.findUnique({
              where: { id: after, organizationId },
              select: { id: true, createdAt: true },
            })
          : null;
        if (after && !anchor) {
          throw new NotFoundException('Invitation cursor not found');
        }
        return transaction.invitation.findMany({
          where: {
            organizationId,
            ...(anchor && {
              OR: [
                { createdAt: { lt: anchor.createdAt } },
                { createdAt: anchor.createdAt, id: { lt: anchor.id } },
              ],
            }),
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: invitationListLimit,
          select: {
            id: true,
            email: true,
            role: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
          },
        });
      },
    );
  }

  async create(
    organizationId: string,
    userId: string,
    email: string,
    role: MembershipRole,
  ) {
    return this.access.mutate(
      organizationId,
      userId,
      async (transaction, actor) => {
        requireRoleManagement(actor.role, role);
        const membership = await transaction.membership.findFirst({
          where: { organizationId, user: { email } },
          select: { id: true },
        });
        if (membership) {
          throw new ConflictException(
            'This account already belongs to the organization',
          );
        }
        const now = new Date();
        const pending = await transaction.invitation.findFirst({
          where: {
            organizationId,
            email,
            expiresAt: { gt: now },
            acceptedAt: null,
            revokedAt: null,
          },
          select: { id: true },
        });
        if (pending) {
          throw new ConflictException(
            'A pending invitation already exists for this email',
          );
        }

        const token = randomBytes(32).toString('base64url');
        const invitation = await transaction.invitation.create({
          data: {
            organizationId,
            email,
            role,
            tokenHash: hashToken(token),
            createdAt: now,
            expiresAt: new Date(now.getTime() + invitationLifetime),
            createdById: userId,
          },
          select: { id: true, expiresAt: true },
        });
        await appendAuditEvent(transaction, {
          organizationId,
          actorId: userId,
          entityId: invitation.id,
          action: 'INVITATION_CREATED',
          newRole: role,
        });
        return { ...invitation, token };
      },
    );
  }

  async revoke(
    organizationId: string,
    userId: string,
    invitationId: string,
  ): Promise<void> {
    await this.access.mutate(
      organizationId,
      userId,
      async (transaction, actor) => {
        requireManager(actor.role);
        const invitation = await transaction.invitation.findUnique({
          where: { id: invitationId, organizationId },
          select: { id: true, role: true, acceptedAt: true, revokedAt: true },
        });
        if (!invitation) {
          throw new NotFoundException('Invitation not found');
        }
        requireRoleManagement(actor.role, invitation.role);
        if (invitation.acceptedAt) {
          throw new ConflictException(
            'This invitation has already been accepted',
          );
        }
        if (invitation.revokedAt) return;
        await transaction.invitation.update({
          where: { id: invitation.id, organizationId },
          data: { revokedAt: new Date() },
        });
        await appendAuditEvent(transaction, {
          organizationId,
          actorId: userId,
          entityId: invitation.id,
          action: 'INVITATION_REVOKED',
          previousRole: invitation.role,
        });
      },
    );
  }

  async accept(
    userId: string,
    token: unknown,
  ): Promise<{ organizationId: string }> {
    const unavailable = new NotFoundException('Invitation not found');
    if (
      typeof token !== 'string' ||
      token.length !== 43 ||
      !invitationTokenPattern.test(token)
    ) {
      throw unavailable;
    }
    const tokenHash = hashToken(token);

    return this.database.client.$transaction(
      async (transaction) => {
        const user = await transaction.user.findUnique({
          where: { id: userId },
          select: { email: true },
        });
        if (!user) throw unavailable;

        // The role authorized at issuance remains valid until expiry or revocation.
        const unconsumedInvite = {
          tokenHash,
          email: user.email,
          acceptedAt: null,
          revokedAt: null,
          role: { in: ['ADMIN', 'MEMBER'] },
        } satisfies Prisma.InvitationWhereUniqueInput;
        const candidate = await transaction.invitation.findUnique({
          where: { ...unconsumedInvite, expiresAt: { gt: new Date() } },
          select: { organizationId: true },
        });
        if (
          !candidate ||
          !(await lockOrganization(transaction, candidate.organizationId))
        ) {
          throw unavailable;
        }

        const { organizationId } = candidate;
        const now = new Date();
        const invitation = await transaction.invitation.findUnique({
          where: {
            ...unconsumedInvite,
            organizationId,
            expiresAt: { gt: now },
          },
          select: { id: true, role: true },
        });
        if (!invitation) throw unavailable;

        const membership = await transaction.membership.findUnique({
          where: { organizationId_userId: { organizationId, userId } },
          select: { id: true },
        });
        if (membership) {
          throw new ConflictException(
            'This account already belongs to the organization',
          );
        }

        await transaction.membership.create({
          data: { organizationId, userId, role: invitation.role },
        });
        await transaction.invitation.update({
          where: { id: invitation.id, organizationId },
          data: { acceptedAt: now, acceptedById: userId },
        });
        await appendAuditEvent(transaction, {
          organizationId,
          actorId: userId,
          entityId: invitation.id,
          action: 'INVITATION_ACCEPTED',
          newRole: invitation.role,
        });
        return { organizationId };
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}
