import { Link } from 'react-router';
import { type CustomerKind } from './customer-api';
import {
  type ActivityType,
  type HistoryFilters,
  activityTypes,
} from './history-api';
import { type SalesKind } from './sales-api';

const entityTypes: Record<CustomerKind | SalesKind, ActivityType> = {
  leads: 'LEAD',
  contacts: 'CONTACT',
  companies: 'COMPANY',
  deals: 'DEAL',
  tasks: 'TASK',
  notes: 'NOTE',
};

export function isActivityRecordId(id: string) {
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(id);
}

export function activityRecordFilters(
  state: unknown,
  organizationId: string,
): HistoryFilters {
  if (!state || typeof state !== 'object' || !('activityRecord' in state))
    return {};
  const record = state.activityRecord;
  if (
    !record ||
    typeof record !== 'object' ||
    !('organizationId' in record) ||
    record.organizationId !== organizationId ||
    !('entityId' in record) ||
    typeof record.entityId !== 'string' ||
    !isActivityRecordId(record.entityId) ||
    !('entityType' in record)
  )
    return {};

  const entityType = activityTypes.find((type) => type === record.entityType);
  return entityType ? { entityType, entityId: record.entityId } : {};
}

export function RecordActivityLink({
  kind,
  record,
}: {
  kind: CustomerKind | SalesKind;
  record: { id: string; organizationId: string };
}) {
  return (
    <Link
      to="/activity"
      state={{
        activityRecord: {
          organizationId: record.organizationId,
          entityType: entityTypes[kind],
          entityId: record.id,
        },
      }}
    >
      View activity
    </Link>
  );
}
