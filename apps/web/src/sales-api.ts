import { apiRequest } from './api';

export type SalesKind = 'deals' | 'tasks' | 'notes';
export const currencies = ['USD', 'EUR', 'GBP', 'BDT', 'JPY'] as const;
export const stageKinds = ['OPEN', 'WON', 'LOST'] as const;
export const taskStatuses = ['OPEN', 'DONE'] as const;
export const taskPriorities = ['LOW', 'NORMAL', 'HIGH'] as const;

export type Currency = (typeof currencies)[number];
export type StageKind = (typeof stageKinds)[number];
export type TaskStatus = (typeof taskStatuses)[number];
export type TaskPriority = (typeof taskPriorities)[number];
export type PipelineStage = {
  id: string;
  name: string;
  position: number;
  kind: StageKind;
};
export type Pipeline = { id: string; name: string; stages: PipelineStage[] };
export type RelatedSummary = {
  id: string;
  name?: string;
  title?: string;
  archivedAt: string | null;
};
export type RelatedIds = {
  leadId?: string | null;
  contactId?: string | null;
  companyId?: string | null;
  dealId?: string | null;
};

export type SalesRecord = RelatedIds & {
  id: string;
  organizationId: string;
  title: string;
  version: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  assigneeId: string | null;
  value?: string;
  currency?: Currency;
  stageId?: string;
  stage?: PipelineStage;
  expectedCloseDate?: string | null;
  status?: StageKind | TaskStatus;
  priority?: TaskPriority;
  description?: string | null;
  dueDate?: string | null;
  body?: string;
  authorId?: string;
  author?: { id: string; displayName: string };
  lead?: RelatedSummary | null;
  contact?: RelatedSummary | null;
  company?: RelatedSummary | null;
  deal?: RelatedSummary | null;
};

export type SalesInput = RelatedIds & {
  title: string;
  assigneeId?: string | null;
  value?: string;
  currency?: Currency;
  stageId?: string;
  expectedCloseDate?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  description?: string | null;
  dueDate?: string | null;
  body?: string;
};

export type SalesFilters = {
  q?: string;
  archived?: boolean;
  assigneeId?: string;
  stageId?: string;
  status?: StageKind | TaskStatus;
  currency?: Currency;
  priority?: TaskPriority;
  dueBefore?: string;
  leadId?: string;
  contactId?: string;
  companyId?: string;
  dealId?: string;
};

const filterFields = {
  deals: ['stageId', 'status', 'currency'],
  tasks: ['status', 'priority', 'dueBefore'],
  notes: ['leadId', 'contactId', 'companyId', 'dealId'],
} as const;

function organizationPath(organizationId: string): `/${string}` {
  return `/organizations/${encodeURIComponent(organizationId)}`;
}

function salesPath(
  organizationId: string,
  kind: SalesKind,
  id?: string,
): `/${string}` {
  const collection = `${organizationPath(organizationId)}/${kind}` as const;
  return id ? `${collection}/${encodeURIComponent(id)}` : collection;
}

export function readPipeline(organizationId: string, signal: AbortSignal) {
  return apiRequest<Pipeline>(`${organizationPath(organizationId)}/pipeline`, {
    signal,
  });
}

export function readSalesRecords(
  organizationId: string,
  kind: SalesKind,
  filters: SalesFilters,
  after: string | null,
  signal: AbortSignal,
) {
  const query = new URLSearchParams();
  for (const key of ['q', 'assigneeId', ...filterFields[kind]] as const) {
    const value = filters[key];
    if (value) query.set(key, value);
  }
  if (filters.archived) query.set('archived', 'true');
  if (after) query.set('after', after);
  return apiRequest<SalesRecord[]>(
    `${salesPath(organizationId, kind)}${query.size ? `?${query}` : ''}`,
    { signal },
  );
}

export function saveSalesRecord(
  organizationId: string,
  kind: SalesKind,
  input: SalesInput,
  record?: Pick<SalesRecord, 'id' | 'version'>,
) {
  return apiRequest<SalesRecord>(salesPath(organizationId, kind, record?.id), {
    method: record ? 'PATCH' : 'POST',
    body: record ? { ...input, version: record.version } : input,
  });
}

export function readSalesRecord(
  organizationId: string,
  kind: SalesKind,
  id: string,
  signal: AbortSignal,
) {
  return apiRequest<SalesRecord>(salesPath(organizationId, kind, id), {
    signal,
  });
}

export function archiveSalesRecord(
  organizationId: string,
  kind: SalesKind,
  record: Pick<SalesRecord, 'id' | 'version'>,
) {
  return apiRequest<void>(
    `${salesPath(organizationId, kind, record.id)}?version=${record.version}`,
    {
      method: 'DELETE',
    },
  );
}

export function restoreSalesRecord(
  organizationId: string,
  kind: SalesKind,
  record: Pick<SalesRecord, 'id' | 'version'>,
) {
  return apiRequest<SalesRecord>(
    `${salesPath(organizationId, kind, record.id)}/restore`,
    {
      method: 'POST',
      body: { version: record.version },
    },
  );
}

export function moveDealStage(
  organizationId: string,
  record: Pick<SalesRecord, 'id' | 'version'>,
  stageId: string,
) {
  return apiRequest<SalesRecord>(
    `${salesPath(organizationId, 'deals', record.id)}/stage`,
    {
      method: 'POST',
      body: { stageId, version: record.version },
    },
  );
}
