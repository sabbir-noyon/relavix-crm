import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { MembershipRole } from '../generated/prisma/enums.js';
import { OrganizationAccess } from './organization-access.js';
import {
  requireManager,
  requireOwner,
  requireRoleManagement,
} from './organization-policy.js';

const rosterLimit = 50;

@Injectable()
export class OrganizationsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(OrganizationAccess) private readonly access: OrganizationAccess,
  ) {}

  async get(organizationId: string, userId: string) {
    const membership = await this.access.requireMembership(
      this.database.client,
      organizationId,
      userId,
    );
    return { ...membership.organization, role: membership.role };
  }

  async rename(organizationId: string, userId: string, name: string) {
    return this.access.mutate(
      organizationId,
      userId,
      async (transaction, actor) => {
        requireOwner(actor.role);
        const organization = await transaction.organization.update({
          where: { id: organizationId },
          data: { name },
          select: { id: true, name: true },
        });
        return { ...organization, role: actor.role };
      },
    );
  }

  async listMembers(organizationId: string, userId: string, after?: string) {
    return this.access.read(
      organizationId,
      userId,
      async (transaction, actor) => {
        requireManager(actor.role);
        const anchor = after
          ? await transaction.membership.findUnique({
              where: { id: after, organizationId },
              select: { id: true, createdAt: true },
            })
          : null;
        if (after && !anchor) {
          throw new NotFoundException('Membership cursor not found');
        }
        const memberships = await transaction.membership.findMany({
          where: {
            organizationId,
            ...(anchor && {
              OR: [
                { createdAt: { gt: anchor.createdAt } },
                { createdAt: anchor.createdAt, id: { gt: anchor.id } },
              ],
            }),
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: rosterLimit,
          select: {
            id: true,
            userId: true,
            role: true,
            user: { select: { email: true, displayName: true } },
          },
        });
        return memberships.map(({ user, ...membership }) => ({
          ...membership,
          ...user,
        }));
      },
    );
  }

  async changeRole(
    organizationId: string,
    userId: string,
    membershipId: string,
    role: MembershipRole,
  ): Promise<void> {
    await this.access.mutate(
      organizationId,
      userId,
      async (transaction, actor) => {
        requireManager(actor.role);
        const target = await this.findMembership(
          transaction,
          organizationId,
          membershipId,
        );
        requireRoleManagement(actor.role, target.role);
        requireRoleManagement(actor.role, role);
        await transaction.membership.update({
          where: { id: target.id, organizationId },
          data: { role },
        });
      },
    );
  }

  async removeMember(
    organizationId: string,
    userId: string,
    membershipId: string,
  ): Promise<void> {
    await this.access.mutate(
      organizationId,
      userId,
      async (transaction, actor) => {
        requireManager(actor.role);
        const target = await this.findMembership(
          transaction,
          organizationId,
          membershipId,
        );
        requireRoleManagement(actor.role, target.role);
        const assignments = {
          where: { organizationId, assigneeId: target.id },
          data: { assigneeId: null },
        };
        await transaction.company.updateMany(assignments);
        await transaction.contact.updateMany(assignments);
        await transaction.lead.updateMany(assignments);
        const versionedAssignments = {
          where: assignments.where,
          data: { assigneeId: null, version: { increment: 1 } },
        };
        await transaction.deal.updateMany(versionedAssignments);
        await transaction.task.updateMany(versionedAssignments);
        await transaction.note.updateMany(versionedAssignments);
        await transaction.membership.delete({
          where: { id: target.id, organizationId },
        });
        await transaction.authSession.updateMany({
          where: {
            userId: target.userId,
            activeOrganizationId: organizationId,
          },
          data: { activeOrganizationId: null },
        });
      },
    );
  }

  async transferOwnership(
    organizationId: string,
    userId: string,
    membershipId: string,
  ): Promise<void> {
    await this.access.mutate(
      organizationId,
      userId,
      async (transaction, actor) => {
        requireOwner(actor.role);
        const target = await this.findMembership(
          transaction,
          organizationId,
          membershipId,
        );
        requireRoleManagement(actor.role, target.role);
        await transaction.membership.update({
          where: { id: actor.id, organizationId },
          data: { role: 'ADMIN' },
        });
        await transaction.membership.update({
          where: { id: target.id, organizationId },
          data: { role: 'OWNER' },
        });
      },
    );
  }

  private async findMembership(
    transaction: Prisma.TransactionClient,
    organizationId: string,
    membershipId: string,
  ) {
    const membership = await transaction.membership.findUnique({
      where: { id: membershipId, organizationId },
      select: { id: true, role: true, userId: true },
    });
    if (!membership) {
      throw new NotFoundException('Membership not found');
    }
    return membership;
  }
}
