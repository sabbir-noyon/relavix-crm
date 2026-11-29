import { BadRequestException } from '@nestjs/common';
import { normalizeEmail } from '../auth/auth-input.js';

export type CustomerKind = 'companies' | 'contacts' | 'leads';

export const leadStatuses = ['NEW', 'CONTACTED', 'QUALIFIED', 'LOST'] as const;
export type CustomerLeadStatus = (typeof leadStatuses)[number];

export const fieldLimits = {
  name: 160,
  phone: 40,
  email: 254,
  website: 2048,
  source: 100,
  notes: 4000,
  q: 160,
} as const;

export interface CustomerInput {
  name?: string;
  assigneeId?: string | null;
  website?: string | null;
  email?: string | null;
  phone?: string | null;
  companyId?: string | null;
  source?: string | null;
  notes?: string | null;
  status?: CustomerLeadStatus;
}

export interface CustomerQuery {
  archived: boolean;
  q?: string;
  after?: string;
  companyId?: string;
  status?: CustomerLeadStatus;
}

const commonFields = ['name', 'assigneeId', 'phone'] as const;
export const customerFields = {
  companies: [...commonFields, 'website'],
  contacts: [...commonFields, 'email', 'companyId'],
  leads: [...commonFields, 'email', 'companyId', 'source', 'notes', 'status'],
} as const satisfies Record<CustomerKind, readonly (keyof CustomerInput)[]>;

const commonQuery = ['archived', 'q', 'after'];
const queryFields: Record<CustomerKind, readonly string[]> = {
  companies: commonQuery,
  contacts: [...commonQuery, 'companyId'],
  leads: [...commonQuery, 'companyId', 'status'],
};

const uuidPattern =
  /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const singleLineControl = /[\p{Cc}\p{Cs}]/u;

export function readCustomerId(value: unknown, field: string): string {
  if (typeof value !== 'string' || !uuidPattern.test(value)) {
    throw new BadRequestException(`${field} must be a UUID.`);
  }
  return value.toLowerCase();
}

function readObject(
  value: unknown,
  allowed: readonly string[],
  label: string,
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException(`${label} must be an object.`);
  }
  if (Object.keys(value).some((field) => !allowed.includes(field))) {
    throw new BadRequestException(`${label} contains an unexpected field.`);
  }
  return value as Record<string, unknown>;
}

function readText(value: unknown, field: keyof typeof fieldLimits): string {
  const length = fieldLimits[field];
  if (
    typeof value !== 'string' ||
    singleLineControl.test(
      field === 'notes' ? value.replace(/[\t\r\n]/g, '') : value,
    ) ||
    value.trim().length > length
  ) {
    throw new BadRequestException(
      `${field} must be text of up to ${length} characters.`,
    );
  }
  return value.trim();
}

function readOptionalText(
  value: unknown,
  field: keyof typeof fieldLimits,
): string | null {
  return value === null ? null : readText(value, field) || null;
}

function readOptionalId(value: unknown, field: string): string | null {
  return value === null ? null : readCustomerId(value, field);
}

function readStatus(value: unknown): CustomerLeadStatus {
  const status = leadStatuses.find((status) => status === value);
  if (!status) throw new BadRequestException('Choose a valid lead status.');
  return status;
}

function readWebsite(value: unknown): string | null {
  const website = readOptionalText(value, 'website');
  if (!website) return null;
  const parsed = URL.parse(website);
  if (
    !/^https?:\/\//i.test(website) ||
    !parsed?.hostname ||
    parsed.username ||
    parsed.password ||
    website.includes('\\')
  ) {
    throw new BadRequestException(
      'Website must be an absolute HTTP or HTTPS URL without credentials.',
    );
  }
  return website;
}

export function readCustomerInput(
  kind: CustomerKind,
  value: unknown,
  mode: 'create',
): CustomerInput & { name: string };
export function readCustomerInput(
  kind: CustomerKind,
  value: unknown,
  mode: 'update',
): CustomerInput;
export function readCustomerInput(
  kind: CustomerKind,
  value: unknown,
  mode: 'create' | 'update',
): CustomerInput {
  const body = readObject(value, customerFields[kind], 'Record data');
  if (!Object.keys(body).length)
    throw new BadRequestException('Provide at least one record field.');

  const input: CustomerInput = {};
  if (mode === 'create' || body.name !== undefined) {
    input.name = readText(body.name, 'name');
    if (!input.name) throw new BadRequestException('Name is required.');
  }
  if (body.assigneeId !== undefined)
    input.assigneeId = readOptionalId(body.assigneeId, 'Assignee ID');
  if (body.companyId !== undefined)
    input.companyId = readOptionalId(body.companyId, 'Company ID');
  if (body.phone !== undefined)
    input.phone = readOptionalText(body.phone, 'phone');
  if (body.website !== undefined) input.website = readWebsite(body.website);
  if (body.source !== undefined)
    input.source = readOptionalText(body.source, 'source');
  if (body.notes !== undefined)
    input.notes = readOptionalText(body.notes, 'notes');
  if (body.status !== undefined) input.status = readStatus(body.status);
  if (body.email !== undefined) {
    const email = readOptionalText(body.email, 'email');
    input.email = email ? normalizeEmail(email) : null;
  }
  return input;
}

export function readCustomerQuery(
  kind: CustomerKind,
  value: unknown,
): CustomerQuery {
  const values = readObject(value, queryFields[kind], 'List filters');
  if (
    values.archived !== undefined &&
    values.archived !== 'true' &&
    values.archived !== 'false'
  ) {
    throw new BadRequestException('archived must be true or false.');
  }

  const query: CustomerQuery = { archived: values.archived === 'true' };
  if (values.q !== undefined) {
    const text = readText(values.q, 'q');
    if (text) query.q = text;
  }
  if (values.after !== undefined)
    query.after = readCustomerId(values.after, 'Cursor');
  if (values.companyId !== undefined)
    query.companyId = readCustomerId(values.companyId, 'Company ID');
  if (values.status !== undefined) query.status = readStatus(values.status);
  return query;
}
