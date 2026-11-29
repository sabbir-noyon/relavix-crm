import { apiRequest } from './api';

export const customerKinds = ['leads', 'contacts', 'companies'] as const;
export type CustomerKind = (typeof customerKinds)[number];
export const leadStatuses = ['NEW', 'CONTACTED', 'QUALIFIED', 'LOST'] as const;
export type LeadStatus = (typeof leadStatuses)[number];

export const leadStatusLabels: Record<LeadStatus, string> = {
  NEW: 'New',
  CONTACTED: 'Contacted',
  QUALIFIED: 'Qualified',
  LOST: 'Lost',
};

export type CustomerAssignee = { id: string; displayName: string };
export type CustomerCompany = {
  id: string;
  name: string;
  archivedAt: string | null;
};

export type CustomerRecord = {
  id: string;
  organizationId: string;
  name: string;
  assigneeId: string | null;
  phone: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  company?: CustomerCompany | null;
  companyId?: string | null;
  email?: string | null;
  status?: LeadStatus;
  source?: string | null;
  notes?: string | null;
  website?: string | null;
};

export type CustomerInput = {
  name: string;
  assigneeId?: string | null;
  phone: string | null;
  companyId?: string | null;
  email?: string | null;
  status?: LeadStatus;
  source?: string | null;
  notes?: string | null;
  website?: string | null;
};

export type CustomerFilters = {
  q: string;
  archived: boolean;
  status: LeadStatus | '';
  companyId: string;
};

export const defaultCustomerFilters: CustomerFilters = {
  q: '',
  archived: false,
  status: '',
  companyId: '',
};

function customerPath(
  organizationId: string,
  kind: CustomerKind,
): `/${string}` {
  return `/organizations/${encodeURIComponent(organizationId)}/${kind}`;
}

function customerRecordPath(
  organizationId: string,
  kind: CustomerKind,
  id: string,
): `/${string}` {
  return `${customerPath(organizationId, kind)}/${encodeURIComponent(id)}`;
}

export function readCustomers(
  organizationId: string,
  kind: CustomerKind,
  filters: CustomerFilters,
  after: string | null,
  signal: AbortSignal,
) {
  const parameters = new URLSearchParams();
  if (filters.q) parameters.set('q', filters.q);
  if (filters.archived) parameters.set('archived', 'true');
  if (kind === 'leads' && filters.status)
    parameters.set('status', filters.status);
  if (kind !== 'companies' && filters.companyId)
    parameters.set('companyId', filters.companyId);
  if (after) parameters.set('after', after);
  const query = parameters.size ? `?${parameters}` : '';

  return apiRequest<CustomerRecord[]>(
    `${customerPath(organizationId, kind)}${query}`,
    { signal },
  );
}

export function readCustomerAssignees(
  organizationId: string,
  signal: AbortSignal,
) {
  return apiRequest<CustomerAssignee[]>(
    `/organizations/${encodeURIComponent(organizationId)}/customer-assignees`,
    { signal },
  );
}

export function saveCustomer(
  organizationId: string,
  kind: CustomerKind,
  input: CustomerInput,
  id?: string,
) {
  const path = id
    ? customerRecordPath(organizationId, kind, id)
    : customerPath(organizationId, kind);
  return apiRequest<CustomerRecord>(path, {
    method: id ? 'PATCH' : 'POST',
    body: input,
  });
}

export function archiveCustomer(
  organizationId: string,
  kind: CustomerKind,
  id: string,
) {
  return apiRequest<void>(customerRecordPath(organizationId, kind, id), {
    method: 'DELETE',
  });
}

export function restoreCustomer(
  organizationId: string,
  kind: CustomerKind,
  id: string,
) {
  return apiRequest<CustomerRecord>(
    `${customerRecordPath(organizationId, kind, id)}/restore`,
    {
      method: 'POST',
    },
  );
}
