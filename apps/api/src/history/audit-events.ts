import type { Prisma } from '../generated/prisma/client.js';
import type { AuditAction, MembershipRole } from '../generated/prisma/enums.js';
import type { HistoryItem } from './history-input.js';

export const auditEntityTypes = {
  ORGANIZATION_CREATED: 'ORGANIZATION',
  ORGANIZATION_RENAMED: 'ORGANIZATION',
  MEMBERSHIP_ROLE_CHANGED: 'MEMBERSHIP',
  MEMBERSHIP_REMOVED: 'MEMBERSHIP',
  OWNERSHIP_TRANSFERRED: 'MEMBERSHIP',
  INVITATION_CREATED: 'INVITATION',
  INVITATION_REVOKED: 'INVITATION',
  INVITATION_ACCEPTED: 'INVITATION',
} as const satisfies Record<AuditAction, string>;

export type AuditItem = HistoryItem & {
  action: AuditAction;
  entityType: (typeof auditEntityTypes)[AuditAction];
  previousRole: MembershipRole | null;
  newRole: MembershipRole | null;
  clearedAssignments: number | null;
};

type AuditEventInput = {
  organizationId: string;
  actorId: string;
  entityId: string;
} & (
  | { action: 'ORGANIZATION_CREATED' | 'ORGANIZATION_RENAMED' }
  | {
      action: 'MEMBERSHIP_ROLE_CHANGED';
      previousRole: MembershipRole;
      newRole: MembershipRole;
    }
  | {
      action: 'MEMBERSHIP_REMOVED';
      previousRole: MembershipRole;
      clearedAssignments: number;
    }
  | {
      action: 'OWNERSHIP_TRANSFERRED';
      previousRole: MembershipRole;
      newRole: 'OWNER';
    }
  | { action: 'INVITATION_CREATED'; newRole: MembershipRole }
  | { action: 'INVITATION_REVOKED'; previousRole: MembershipRole }
  | { action: 'INVITATION_ACCEPTED'; newRole: MembershipRole }
);

export async function appendAuditEvent(
  transaction: Prisma.TransactionClient,
  event: AuditEventInput,
): Promise<void> {
  const { organizationId, actorId, entityId, action } = event;
  await transaction.auditEvent.create({
    data: {
      organizationId,
      actorId,
      entityId,
      action,
      previousRole: 'previousRole' in event ? event.previousRole : null,
      newRole: 'newRole' in event ? event.newRole : null,
      clearedAssignments:
        'clearedAssignments' in event ? event.clearedAssignments : null,
    },
    select: { id: true },
  });
}
