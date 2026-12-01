import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { OrganizationAccess } from '../organizations/organization-access.js';
import { requireManager } from '../organizations/organization-policy.js';
import type {
  CustomerInput,
  CustomerKind,
  CustomerQuery,
} from './customer-input.js';
import {
  findCustomer,
  findCustomerPage,
  insertCustomer,
  updateCustomer,
  type CustomerScope,
} from './customer-records.js';

const entityTypes = {
  companies: 'COMPANY',
  contacts: 'CONTACT',
  leads: 'LEAD',
} as const;
type ActivityAction = 'CREATED' | 'UPDATED' | 'ARCHIVED' | 'RESTORED';

async function requireCustomer(
  db: Prisma.TransactionClient,
  kind: CustomerKind,
  scope: CustomerScope,
) {
  const row = await findCustomer(db, kind, scope);
  if (!row) throw new NotFoundException('Record not found.');
  return row;
}

async function checkAssignee(
  db: Prisma.TransactionClient,
  organizationId: string,
  assigneeId: string | null | undefined,
) {
  if (!assigneeId) return;
  const member = await db.membership.findUnique({
    where: { organizationId_id: { organizationId, id: assigneeId } },
    select: { id: true },
  });
  if (!member) throw new NotFoundException('Assignee not found.');
}

async function checkCompany(
  db: Prisma.TransactionClient,
  organizationId: string,
  companyId: string | null | undefined,
) {
  if (!companyId) return;
  const company = await db.company.findUnique({
    where: {
      organizationId_id: { organizationId, id: companyId },
      archivedAt: null,
    },
    select: { id: true },
  });
  if (!company) throw new NotFoundException('Company not found.');
}

async function recordActivity(
  db: Prisma.TransactionClient,
  kind: CustomerKind,
  scope: CustomerScope,
  actorId: string,
  action: ActivityAction,
) {
  await db.customerActivity.create({
    data: {
      organizationId: scope.organizationId,
      actorId,
      entityType: entityTypes[kind],
      entityId: scope.id,
      action,
    },
  });
}

@Injectable()
export class CustomersService {
  constructor(
    @Inject(OrganizationAccess) private readonly access: OrganizationAccess,
  ) {}

  list(
    kind: CustomerKind,
    organizationId: string,
    actorId: string,
    query: CustomerQuery,
  ) {
    return this.access.read(organizationId, actorId, async (db) => {
      if (!query.after)
        return findCustomerPage(db, kind, organizationId, query);

      const [anchor] = await findCustomerPage(
        db,
        kind,
        organizationId,
        query,
        undefined,
        query.after,
      );
      if (!anchor) throw new NotFoundException('Cursor not found.');
      return findCustomerPage(db, kind, organizationId, query, anchor);
    });
  }

  get(kind: CustomerKind, scope: CustomerScope, actorId: string) {
    return this.access.read(scope.organizationId, actorId, (db) =>
      requireCustomer(db, kind, scope),
    );
  }

  create(
    kind: CustomerKind,
    organizationId: string,
    actorId: string,
    input: CustomerInput & { name: string },
  ) {
    return this.access.mutate(
      organizationId,
      actorId,
      async (db, membership) => {
        let assigneeId = input.assigneeId ?? null;
        if (membership.role === 'MEMBER') {
          if (
            input.assigneeId !== undefined &&
            input.assigneeId !== membership.id
          ) {
            throw new ForbiddenException(
              'Members can only assign records to themselves.',
            );
          }
          assigneeId = membership.id;
        } else {
          await checkAssignee(db, organizationId, assigneeId);
        }
        await checkCompany(db, organizationId, input.companyId);
        const row = await insertCustomer(db, kind, {
          ...input,
          organizationId,
          assigneeId,
        });
        await recordActivity(
          db,
          kind,
          { organizationId, id: row.id },
          actorId,
          'CREATED',
        );
        return row;
      },
    );
  }

  update(
    kind: CustomerKind,
    scope: CustomerScope,
    actorId: string,
    input: CustomerInput,
  ) {
    return this.access.mutate(
      scope.organizationId,
      actorId,
      async (db, membership) => {
        const existing = await requireCustomer(db, kind, scope);
        if (membership.role === 'MEMBER') {
          if (existing.assigneeId !== membership.id) {
            throw new ForbiddenException(
              'Members can only edit their assigned records.',
            );
          }
          if (
            input.assigneeId !== undefined &&
            input.assigneeId !== existing.assigneeId
          ) {
            throw new ForbiddenException(
              'Members cannot change record assignments.',
            );
          }
        }
        if (existing.archivedAt)
          throw new ConflictException('Restore this record before editing it.');
        if (input.assigneeId !== existing.assigneeId) {
          await checkAssignee(db, scope.organizationId, input.assigneeId);
        }
        const existingCompany =
          'companyId' in existing ? existing.companyId : null;
        if (input.companyId !== existingCompany)
          await checkCompany(db, scope.organizationId, input.companyId);
        if (
          kind === 'contacts' &&
          input.companyId &&
          input.companyId !== existingCompany
        ) {
          const conflictingDeal = await db.deal.findFirst({
            where: {
              organizationId: scope.organizationId,
              contactId: scope.id,
              archivedAt: null,
              companyId: { not: input.companyId },
            },
            select: { id: true },
          });
          if (conflictingDeal) {
            throw new ConflictException(
              'Update linked deal companies before changing this contact company.',
            );
          }
        }
        const row = await updateCustomer(db, kind, scope, input);
        await recordActivity(db, kind, scope, actorId, 'UPDATED');
        return row;
      },
    );
  }

  setArchived(
    kind: CustomerKind,
    scope: CustomerScope,
    actorId: string,
    archived: boolean,
  ) {
    return this.access.mutate(
      scope.organizationId,
      actorId,
      async (db, membership) => {
        requireManager(membership.role);
        const existing = await requireCustomer(db, kind, scope);
        if (Boolean(existing.archivedAt) === archived) return existing;

        const row = await updateCustomer(db, kind, scope, {
          archivedAt: archived ? new Date() : null,
        });
        await recordActivity(
          db,
          kind,
          scope,
          actorId,
          archived ? 'ARCHIVED' : 'RESTORED',
        );
        return row;
      },
    );
  }

  assignees(organizationId: string, actorId: string) {
    return this.access.read(organizationId, actorId, async (db, membership) => {
      const members = await db.membership.findMany({
        where: {
          organizationId,
          ...(membership.role === 'MEMBER' ? { id: membership.id } : {}),
        },
        orderBy: [{ user: { displayName: 'asc' } }, { id: 'asc' }],
        select: { id: true, user: { select: { displayName: true } } },
      });
      return members.map(({ id, user }) => ({
        id,
        displayName: user.displayName,
      }));
    });
  }
}
