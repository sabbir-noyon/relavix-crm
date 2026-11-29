import type { Prisma } from '../generated/prisma/client.js';
import type {
  CustomerInput,
  CustomerKind,
  CustomerQuery,
} from './customer-input.js';

const companySummary = { id: true, name: true, archivedAt: true } as const;

export interface CustomerScope {
  organizationId: string;
  id: string;
}

const pageOrder = [{ createdAt: 'desc' }, { id: 'desc' }] as const;
export const customerPageSize = 50;

export function findCustomerPage(
  db: Prisma.TransactionClient,
  kind: CustomerKind,
  organizationId: string,
  query: CustomerQuery,
  before?: { createdAt: Date; id: string },
  onlyId?: string,
) {
  const name = query.q
    ? {
        contains: query.q.replace(/[\\%_]/g, '\\$&'),
        mode: 'insensitive' as const,
      }
    : undefined;
  const where = {
    organizationId,
    archivedAt: query.archived ? { not: null } : null,
    ...(onlyId ? { id: onlyId } : {}),
    ...(before
      ? {
          AND: [
            {
              OR: [
                { createdAt: { lt: before.createdAt } },
                { createdAt: before.createdAt, id: { lt: before.id } },
              ],
            },
          ],
        }
      : {}),
  };
  const options = {
    orderBy: [...pageOrder],
    take: onlyId ? 1 : customerPageSize,
  };
  if (kind === 'companies') {
    return db.company.findMany({
      ...options,
      where: { ...where, ...(name ? { name } : {}) },
    });
  }

  const include = { company: { select: companySummary } };
  const personWhere = {
    ...where,
    ...(query.companyId ? { companyId: query.companyId } : {}),
    ...(name ? { OR: [{ name }, { email: name }] } : {}),
  };
  if (kind === 'contacts')
    return db.contact.findMany({ ...options, where: personWhere, include });
  return db.lead.findMany({
    ...options,
    where: {
      ...personWhere,
      ...(query.status ? { status: query.status } : {}),
    },
    include,
  });
}

export function findCustomer(
  db: Prisma.TransactionClient,
  kind: CustomerKind,
  scope: CustomerScope,
) {
  const where = { organizationId_id: scope };
  const include = { company: { select: companySummary } };
  switch (kind) {
    case 'companies':
      return db.company.findUnique({ where });
    case 'contacts':
      return db.contact.findUnique({ where, include });
    case 'leads':
      return db.lead.findUnique({ where, include });
  }
}

export function insertCustomer(
  db: Prisma.TransactionClient,
  kind: CustomerKind,
  data: CustomerInput & { organizationId: string; name: string },
) {
  const include = { company: { select: companySummary } };
  switch (kind) {
    case 'companies':
      return db.company.create({ data });
    case 'contacts':
      return db.contact.create({ data, include });
    case 'leads':
      return db.lead.create({ data, include });
  }
}

export function updateCustomer(
  db: Prisma.TransactionClient,
  kind: CustomerKind,
  scope: CustomerScope,
  data: CustomerInput & { archivedAt?: Date | null },
) {
  const where = { organizationId_id: scope };
  const include = { company: { select: companySummary } };
  switch (kind) {
    case 'companies':
      return db.company.update({ where, data });
    case 'contacts':
      return db.contact.update({ where, data, include });
    case 'leads':
      return db.lead.update({ where, data, include });
  }
}
