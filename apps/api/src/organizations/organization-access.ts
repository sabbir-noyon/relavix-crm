import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { MembershipRole } from '../generated/prisma/enums.js';

interface OrganizationMembership {
  id: string;
  role: MembershipRole;
  organization: { id: string; name: string };
}

export async function lockOrganization(
  transaction: Prisma.TransactionClient,
  organizationId: string,
): Promise<boolean> {
  const organizations = await transaction.$queryRaw<{ id: string }[]>`
    SELECT id FROM organizations WHERE id = ${organizationId}::uuid FOR UPDATE
  `;
  return organizations.length === 1;
}

@Injectable()
export class OrganizationAccess {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
  ) {}

  async requireMembership(
    database: Prisma.TransactionClient,
    organizationId: string,
    userId: string,
  ): Promise<OrganizationMembership> {
    const membership = await database.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      select: {
        id: true,
        role: true,
        organization: { select: { id: true, name: true } },
      },
    });
    if (!membership) {
      throw new NotFoundException('Organization not found');
    }
    return membership;
  }

  async read<T>(
    organizationId: string,
    userId: string,
    operation: (
      transaction: Prisma.TransactionClient,
      membership: OrganizationMembership,
    ) => Promise<T>,
  ): Promise<T> {
    return this.database.client.$transaction(
      async (transaction) => {
        const membership = await this.requireMembership(
          transaction,
          organizationId,
          userId,
        );
        return operation(transaction, membership);
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async mutate<T>(
    organizationId: string,
    userId: string,
    operation: (
      transaction: Prisma.TransactionClient,
      membership: OrganizationMembership,
    ) => Promise<T>,
  ): Promise<T> {
    await this.requireMembership(this.database.client, organizationId, userId);
    return this.database.client.$transaction(
      async (transaction) => {
        if (!(await lockOrganization(transaction, organizationId))) {
          throw new NotFoundException('Organization not found');
        }
        const membership = await this.requireMembership(
          transaction,
          organizationId,
          userId,
        );
        return operation(transaction, membership);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}
