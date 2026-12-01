import { apiRequest } from './api';
import { type LeadStatus } from './customer-api';
import { type Currency, type StageKind, type TaskStatus } from './sales-api';

export type CreationRange = { from?: string; to?: string };

export type ReportFilters = CreationRange & {
  assigneeId?: string;
  leadStatus?: LeadStatus;
  dealStatus?: StageKind;
  taskStatus?: TaskStatus;
};

type RecordCounts = { active: number; archived: number };

export type OverviewReport = {
  period: {
    from: string | null;
    to: string | null;
    asOf: string;
    upcomingThrough: string;
  };
  leads: RecordCounts & { byStatus: { status: LeadStatus; count: number }[] };
  contacts: RecordCounts;
  companies: RecordCounts;
  deals: {
    open: number;
    won: number;
    lost: number;
    archived: number;
    byStage: { id: string; name: string; kind: StageKind; count: number }[];
    byCurrency: { currency: Currency; openValue: string; wonValue: string }[];
  };
  tasks: {
    open: number;
    done: number;
    archived: number;
    overdue: number;
    upcoming: number;
    unscheduled: number;
  };
};

export function readOverviewReport(
  organizationId: string,
  filters: ReportFilters,
  signal: AbortSignal,
) {
  const query = new URLSearchParams();
  for (const field of [
    'from',
    'to',
    'assigneeId',
    'leadStatus',
    'dealStatus',
    'taskStatus',
  ] as const) {
    const value = filters[field];
    if (value) query.set(field, value);
  }
  return apiRequest<OverviewReport>(
    `/organizations/${encodeURIComponent(organizationId)}/reports/overview${query.size ? `?${query}` : ''}`,
    { signal },
  );
}
