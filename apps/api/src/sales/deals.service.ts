import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { MembershipRole } from '../generated/prisma/enums.js';
import { OrganizationAccess } from '../organizations/organization-access.js';
import { requireManager } from '../organizations/organization-policy.js';
import {
  readCurrency,
  readMoney,
  type DealCreate,
  type DealPatch,
  type DealQuery,
} from './deal-input.js';
import { stageSummary } from './pipeline.service.js';

export const dealPageSize = 50;
const relatedSummary = { id: true, name: true, archivedAt: true } as const;
const dealInclude = {
  stage: { select: stageSummary },
  contact: { select: { ...relatedSummary, companyId: true } },
  company: { select: relatedSummary },
} satisfies Prisma.DealInclude;
type DealRow = Prisma.DealGetPayload<{ include: typeof dealInclude }>;
export interface DealScope {
  organizationId: string;
  id: string;
}

function viewDeal({ value, expectedCloseDate, contact, ...row }: DealRow) {
  return {
    ...row,
    status: row.stage.kind,
    value: value.toFixed(row.currency === 'JPY' ? 0 : 2),
    expectedCloseDate: expectedCloseDate?.toISOString().slice(0, 10) ?? null,
    contact: contact
      ? { id: contact.id, name: contact.name, archivedAt: contact.archivedAt }
      : null,
  };
}

function dealFilters(
  organizationId: string,
  query: DealQuery,
): Prisma.DealWhereInput {
  return {
    organizationId,
    archivedAt: query.archived ? { not: null } : null,
    ...(query.q
      ? {
          title: {
            contains: query.q.replace(/[\\%_]/g, '\\$&'),
            mode: 'insensitive',
          },
        }
      : {}),
    ...(query.stageId ? { stageId: query.stageId } : {}),
    ...(query.status ? { stage: { kind: query.status } } : {}),
    ...(query.currency ? { currency: query.currency } : {}),
    ...(query.assigneeId ? { assigneeId: query.assigneeId } : {}),
  };
}

async function requireDeal(
  db: Prisma.TransactionClient,
  scope: DealScope,
): Promise<DealRow> {
  const row = await db.deal.findUnique({
    where: { organizationId_id: scope },
    include: dealInclude,
  });
  if (!row) throw new NotFoundException('Deal not found.');
  return row;
}

async function requireStage(
  db: Prisma.TransactionClient,
  organizationId: string,
  id: string,
) {
  const stage = await db.pipelineStage.findUnique({
    where: { organizationId_id: { organizationId, id } },
    select: stageSummary,
  });
  if (!stage) throw new NotFoundException('Stage not found.');
  return stage;
}

async function requireAssignee(
  db: Prisma.TransactionClient,
  organizationId: string,
  id: string,
) {
  const membership = await db.membership.findUnique({
    where: { organizationId_id: { organizationId, id } },
    select: { id: true },
  });
  if (!membership) throw new NotFoundException('Assignee not found.');
}

async function checkRelations(
  db: Prisma.TransactionClient,
  organizationId: string,
  links: { companyId?: string | null; contactId?: string | null },
  existing?: DealRow,
  forceCheckPair = false,
) {
  const companyId =
    links.companyId === undefined ? existing?.companyId : links.companyId;
  const contactId =
    links.contactId === undefined ? existing?.contactId : links.contactId;
  const newCompany = Boolean(companyId && companyId !== existing?.companyId);
  const newContact = Boolean(contactId && contactId !== existing?.contactId);

  if (companyId && newCompany) {
    const company = await db.company.findUnique({
      where: {
        organizationId_id: { organizationId, id: companyId },
        archivedAt: null,
      },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('Company not found.');
  }

  let contactCompany = existing?.contact?.companyId;
  if (contactId && newContact) {
    const contact = await db.contact.findUnique({
      where: {
        organizationId_id: { organizationId, id: contactId },
        archivedAt: null,
      },
      select: { companyId: true },
    });
    if (!contact) throw new NotFoundException('Contact not found.');
    contactCompany = contact.companyId;
  }

  if (
    (forceCheckPair ||
      links.companyId !== undefined ||
      links.contactId !== undefined) &&
    companyId &&
    contactId &&
    contactCompany &&
    contactCompany !== companyId
  ) {
    throw new ConflictException('The contact belongs to a different company.');
  }
}

function requireEditor(
  role: MembershipRole,
  currentAssigneeId: string | null,
  membershipId: string,
) {
  if (role === 'MEMBER' && currentAssigneeId !== membershipId) {
    throw new ForbiddenException('Members can only edit their assigned deals.');
  }
}

function requireVersion(row: DealRow, version: number) {
  if (row.version !== version)
    throw new ConflictException('This deal changed. Reload it and try again.');
}

function requireActive(row: DealRow) {
  if (row.archivedAt)
    throw new ConflictException('Restore this deal before editing it.');
}

async function writeActivity(
  db: Prisma.TransactionClient,
  scope: DealScope,
  actorId: string,
  details:
    | { action: 'CREATED' | 'UPDATED' | 'ARCHIVED' | 'RESTORED' }
    | { action: 'STAGE_CHANGED'; fromStageId: string; toStageId: string },
) {
  await db.salesActivity.create({
    data: {
      organizationId: scope.organizationId,
      entityType: 'DEAL',
      entityId: scope.id,
      actorId,
      ...details,
    },
  });
}

async function saveDeal(
  db: Prisma.TransactionClient,
  scope: DealScope,
  version: number,
  data: Prisma.DealUncheckedUpdateInput,
) {
  try {
    return await db.deal.update({
      where: { organizationId_id: scope, version },
      data: { ...data, version: { increment: 1 } },
      include: dealInclude,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      throw new ConflictException(
        'This deal changed. Reload it and try again.',
      );
    }
    throw error;
  }
}

@Injectable()
export class DealsService {
  constructor(
    @Inject(OrganizationAccess) private readonly access: OrganizationAccess,
  ) {}

  list(organizationId: string, actorId: string, query: DealQuery) {
    return this.access.read(organizationId, actorId, async (db) => {
      if (query.stageId) await requireStage(db, organizationId, query.stageId);
      if (query.assigneeId)
        await requireAssignee(db, organizationId, query.assigneeId);

      const where = dealFilters(organizationId, query);
      if (query.after) {
        const cursor = await db.deal.findFirst({
          where: { ...where, id: query.after },
          select: { id: true, createdAt: true },
        });
        if (!cursor) throw new NotFoundException('Cursor not found.');
        where.OR = [
          { createdAt: { lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, id: { lt: cursor.id } },
        ];
      }
      const rows = await db.deal.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: dealPageSize,
        include: dealInclude,
      });
      return rows.map(viewDeal);
    });
  }

  get(scope: DealScope, actorId: string) {
    return this.access.read(scope.organizationId, actorId, async (db) =>
      viewDeal(await requireDeal(db, scope)),
    );
  }

  create(organizationId: string, actorId: string, input: DealCreate) {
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
              'Members can only assign deals to themselves.',
            );
          }
          assigneeId = membership.id;
        } else if (assigneeId) {
          await requireAssignee(db, organizationId, assigneeId);
        }

        await requireStage(db, organizationId, input.stageId);
        await checkRelations(db, organizationId, input);
        const row = await db.deal.create({
          data: { ...input, organizationId, assigneeId },
          include: dealInclude,
        });
        await writeActivity(db, { organizationId, id: row.id }, actorId, {
          action: 'CREATED',
        });
        return viewDeal(row);
      },
    );
  }

  update(scope: DealScope, actorId: string, { version, changes }: DealPatch) {
    return this.access.mutate(
      scope.organizationId,
      actorId,
      async (db, membership) => {
        const row = await requireDeal(db, scope);
        requireEditor(membership.role, row.assigneeId, membership.id);
        requireVersion(row, version);
        requireActive(row);

        if (
          changes.assigneeId !== undefined &&
          changes.assigneeId !== row.assigneeId
        ) {
          if (membership.role === 'MEMBER')
            throw new ForbiddenException(
              'Members cannot change deal assignments.',
            );
          if (changes.assigneeId)
            await requireAssignee(db, scope.organizationId, changes.assigneeId);
        }
        await checkRelations(db, scope.organizationId, changes, row);
        if (changes.value !== undefined || changes.currency !== undefined) {
          readMoney(
            changes.value ?? row.value.toString(),
            changes.currency ?? readCurrency(row.currency),
          );
        }
        const updated = await saveDeal(db, scope, version, changes);
        await writeActivity(db, scope, actorId, { action: 'UPDATED' });
        return viewDeal(updated);
      },
    );
  }

  moveStage(
    scope: DealScope,
    actorId: string,
    stageId: string,
    version: number,
  ) {
    return this.access.mutate(
      scope.organizationId,
      actorId,
      async (db, membership) => {
        const row = await requireDeal(db, scope);
        requireEditor(membership.role, row.assigneeId, membership.id);
        requireVersion(row, version);
        requireActive(row);
        if (row.stageId === stageId) return viewDeal(row);

        const stage = await requireStage(db, scope.organizationId, stageId);
        if (
          row.stage.kind !== 'OPEN' &&
          stage.kind !== 'OPEN' &&
          row.stage.kind !== stage.kind
        ) {
          throw new ConflictException(
            'Reopen this deal before changing its outcome.',
          );
        }
        const updated = await saveDeal(db, scope, version, { stageId });
        await writeActivity(db, scope, actorId, {
          action: 'STAGE_CHANGED',
          fromStageId: row.stageId,
          toStageId: stageId,
        });
        return viewDeal(updated);
      },
    );
  }

  setArchived(
    scope: DealScope,
    actorId: string,
    version: number,
    archived: boolean,
  ) {
    return this.access.mutate(
      scope.organizationId,
      actorId,
      async (db, membership) => {
        requireManager(membership.role);
        const row = await requireDeal(db, scope);
        requireVersion(row, version);
        if (Boolean(row.archivedAt) === archived) return viewDeal(row);
        if (!archived)
          await checkRelations(db, scope.organizationId, {}, row, true);

        const updated = await saveDeal(db, scope, version, {
          archivedAt: archived ? new Date() : null,
        });
        await writeActivity(db, scope, actorId, {
          action: archived ? 'ARCHIVED' : 'RESTORED',
        });
        return viewDeal(updated);
      },
    );
  }
}
