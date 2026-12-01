import { apiRequest } from './api';
import { type CreationRange } from './reporting-api';
import { type Role } from './session-api';

export const activityTypes = [
  'LEAD',
  'CONTACT',
  'COMPANY',
  'DEAL',
  'TASK',
  'NOTE',
] as const;
export type ActivityType = (typeof activityTypes)[number];
export type HistoryKind = 'activity' | 'audit';
export type HistoryFilters = CreationRange & {
  entityType?: ActivityType;
  entityId?: string;
};

type HistoryEntry = {
  id: string;
  entityId: string;
  createdAt: string;
  actor: { id: string; displayName: string };
};

type Stage = { id: string; name: string };

export type ActivityEntry = HistoryEntry & {
  entityType: ActivityType;
  action: 'CREATED' | 'UPDATED' | 'ARCHIVED' | 'RESTORED' | 'STAGE_CHANGED';
  fromStage: Stage | null;
  toStage: Stage | null;
};

export type AuditEntry = HistoryEntry & {
  entityType: 'ORGANIZATION' | 'MEMBERSHIP' | 'INVITATION';
  action:
    | 'ORGANIZATION_CREATED'
    | 'ORGANIZATION_RENAMED'
    | 'MEMBERSHIP_ROLE_CHANGED'
    | 'MEMBERSHIP_REMOVED'
    | 'OWNERSHIP_TRANSFERRED'
    | 'INVITATION_CREATED'
    | 'INVITATION_REVOKED'
    | 'INVITATION_ACCEPTED';
  previousRole: Role | null;
  newRole: Role | null;
  clearedAssignments: number | null;
};

export type HistoryPage = {
  items: (ActivityEntry | AuditEntry)[];
  nextCursor: string | null;
};

export function readHistory(
  organizationId: string,
  kind: HistoryKind,
  filters: HistoryFilters,
  after: string | null,
  signal: AbortSignal,
) {
  const query = new URLSearchParams();
  if (filters.from) query.set('from', filters.from);
  if (filters.to) query.set('to', filters.to);
  if (kind === 'activity' && filters.entityType) {
    query.set('entityType', filters.entityType);
    if (filters.entityId) query.set('entityId', filters.entityId);
  }
  if (after) query.set('after', after);
  return apiRequest<HistoryPage>(
    `/organizations/${encodeURIComponent(organizationId)}/${kind}${query.size ? `?${query}` : ''}`,
    { signal },
  );
}
