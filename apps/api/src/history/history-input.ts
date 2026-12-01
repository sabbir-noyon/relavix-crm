import { BadRequestException } from '@nestjs/common';
import { readSalesObject, readDateOnly } from '../sales/sales-input.js';
import { readWorkId } from '../work/work-input.js';

export const activityTypes = [
  'COMPANY',
  'CONTACT',
  'LEAD',
  'DEAL',
  'TASK',
  'NOTE',
] as const;
export const activityActions = [
  'CREATED',
  'UPDATED',
  'ARCHIVED',
  'RESTORED',
  'STAGE_CHANGED',
] as const;
export const historyDefaultLimit = 25;
export const historyMaxLimit = 100;

export type ActivityType = (typeof activityTypes)[number];
type ActivityAction = (typeof activityActions)[number];
export type HistorySource = 'c' | 's' | 'a';
export type HistoryCursor = { source: HistorySource; id: string };
export type HistoryQuery = {
  from?: Date;
  to?: Date;
  after?: HistoryCursor;
  limit: number;
};
export type ActivityQuery = HistoryQuery & {
  entityType?: ActivityType;
  entityId?: string;
};
export type HistoryItem = {
  id: string;
  entityId: string;
  createdAt: Date;
  actor: { id: string; displayName: string };
};
export type ActivityItem = HistoryItem & {
  entityType: ActivityType;
  action: ActivityAction;
  fromStage: { id: string; name: string } | null;
  toStage: { id: string; name: string } | null;
};

const commonFilters = ['from', 'to', 'after', 'limit'];

function readCursor(value: unknown, kind: 'activity' | 'audit'): HistoryCursor {
  if (typeof value !== 'string' || value.length !== 38 || value[1] !== '.') {
    throw new BadRequestException('History cursor is invalid.');
  }
  const source = value[0];
  if (
    (source !== 'c' && source !== 's' && source !== 'a') ||
    (source === 'a') !== (kind === 'audit')
  ) {
    throw new BadRequestException('History cursor is invalid.');
  }
  return { source, id: readWorkId(value.slice(2), 'Cursor ID') };
}

function readLimit(value: unknown): number {
  if (value === undefined) return historyDefaultLimit;
  if (typeof value === 'string' && /^[1-9]\d{0,2}$/.test(value)) {
    const limit = Number(value);
    if (limit <= historyMaxLimit) return limit;
  }
  throw new BadRequestException(
    `Page size must be between 1 and ${historyMaxLimit}.`,
  );
}

function readHistoryQuery(
  values: Record<string, unknown>,
  kind: 'activity' | 'audit',
): HistoryQuery {
  const query: HistoryQuery = { limit: readLimit(values.limit) };
  if (values.from !== undefined) query.from = readDateOnly(values.from, 'From');
  if (values.to !== undefined) query.to = readDateOnly(values.to, 'To');
  if (query.from && query.to && query.from >= query.to) {
    throw new BadRequestException('From must be before To.');
  }
  if (values.after !== undefined) query.after = readCursor(values.after, kind);
  return query;
}

export function readActivityQuery(value: unknown): ActivityQuery {
  const values = readSalesObject(
    value,
    [...commonFilters, 'entityType', 'entityId'],
    'Activity filters',
  );
  const query: ActivityQuery = readHistoryQuery(values, 'activity');
  if (values.entityType !== undefined) {
    const entityType = activityTypes.find((type) => type === values.entityType);
    if (!entityType)
      throw new BadRequestException('Choose a valid record type.');
    query.entityType = entityType;
  }
  if (values.entityId !== undefined) {
    if (!query.entityType)
      throw new BadRequestException('Select a record type with the record ID.');
    query.entityId = readWorkId(values.entityId, 'Record ID');
  }
  return query;
}

export function readAuditQuery(value: unknown): HistoryQuery {
  return readHistoryQuery(
    readSalesObject(value, commonFilters, 'Audit filters'),
    'audit',
  );
}
