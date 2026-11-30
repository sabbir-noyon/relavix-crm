import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { MembershipRole } from '../generated/prisma/enums.js';
import {
  relatedFields,
  requireSingleRelatedRecord,
  type RelatedIds,
} from './work-input.js';

type Actor = { id: string; role: MembershipRole };

export async function requireWorkAssignee(
  db: Prisma.TransactionClient,
  organizationId: string,
  assigneeId: string | null | undefined,
): Promise<void> {
  if (!assigneeId) return;
  const assignee = await db.membership.findUnique({
    where: { organizationId_id: { organizationId, id: assigneeId } },
    select: { id: true },
  });
  if (!assignee) throw new NotFoundException('Assignee not found.');
}

export function initialWorkAssignee(
  actor: Actor,
  requested?: string | null,
): string | null {
  if (actor.role !== 'MEMBER') return requested ?? null;
  if (requested !== undefined && requested !== actor.id) {
    throw new ForbiddenException(
      'Members can only assign records to themselves.',
    );
  }
  return actor.id;
}

export function requireWorkEdit(
  actor: Actor,
  existing: { assigneeId: string | null },
  requested?: string | null,
): void {
  if (
    actor.role === 'MEMBER' &&
    (existing.assigneeId !== actor.id ||
      (requested !== undefined && requested !== actor.id))
  ) {
    throw new ForbiddenException(
      'Members can only edit their assigned records and keep their assignment.',
    );
  }
}

export function requireWorkVersion(current: number, requested: number): void {
  if (current !== requested) {
    throw new ConflictException(
      'This record changed. Reload it before trying again.',
    );
  }
}

export async function requireWorkRelations(
  db: Prisma.TransactionClient,
  organizationId: string,
  changes: Partial<RelatedIds>,
  existing?: RelatedIds,
): Promise<void> {
  requireSingleRelatedRecord({ ...existing, ...changes });
  for (const field of relatedFields) {
    const id = changes[field];
    if (!id || id === existing?.[field]) continue;

    const args = {
      where: { organizationId_id: { organizationId, id }, archivedAt: null },
      select: { id: true },
    };
    const related = await (field === 'leadId'
      ? db.lead.findUnique(args)
      : field === 'contactId'
        ? db.contact.findUnique(args)
        : field === 'companyId'
          ? db.company.findUnique(args)
          : db.deal.findUnique(args));
    if (!related) throw new NotFoundException('Related record not found.');
  }
}
