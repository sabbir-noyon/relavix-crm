import { BadRequestException } from '@nestjs/common';
import { readCustomerId } from '../customers/customer-input.js';
import { readDateOnly, readSalesObject, readVersion } from './sales-input.js';

export const currencies = ['USD', 'EUR', 'GBP', 'BDT', 'JPY'] as const;
export const stageKinds = ['OPEN', 'WON', 'LOST'] as const;
export type DealCurrency = (typeof currencies)[number];
export type StageKind = (typeof stageKinds)[number];

const decimal = /^\d{1,12}(?:\.\d{1,2})?$/;
const jpyDecimal = /^\d{1,12}$/;
const controls = /[\p{Cc}\p{Cs}]/u;
export const dealTextLimit = 160;

interface DealFields {
  title?: string;
  value?: string;
  currency?: DealCurrency;
  assigneeId?: string | null;
  contactId?: string | null;
  companyId?: string | null;
  expectedCloseDate?: Date | null;
}

export interface DealCreate extends DealFields {
  title: string;
  value: string;
  currency: DealCurrency;
  stageId: string;
}

export interface DealPatch {
  version: number;
  changes: DealFields;
}

export interface DealQuery {
  archived: boolean;
  q?: string;
  after?: string;
  stageId?: string;
  status?: StageKind;
  currency?: DealCurrency;
  assigneeId?: string;
}

const fields = [
  'title',
  'value',
  'currency',
  'assigneeId',
  'contactId',
  'companyId',
  'expectedCloseDate',
];

function readText(value: unknown, field: string): string {
  if (
    typeof value !== 'string' ||
    controls.test(value) ||
    value.trim().length > dealTextLimit
  ) {
    throw new BadRequestException(
      `${field} must be text of up to ${dealTextLimit} characters.`,
    );
  }
  return value.trim();
}

export function readCurrency(value: unknown): DealCurrency {
  const currency = currencies.find((candidate) => candidate === value);
  if (!currency) throw new BadRequestException('Choose a supported currency.');
  return currency;
}

export function readMoney(value: unknown, currency?: DealCurrency): string {
  if (
    typeof value !== 'string' ||
    !(currency === 'JPY' ? jpyDecimal : decimal).test(value)
  ) {
    const fraction =
      currency === 'JPY'
        ? ' and no fractional digits'
        : ' and up to 2 fractional digits';
    throw new BadRequestException(
      `Value must be nonnegative decimal text with up to 12 integral digits${fraction}.`,
    );
  }
  return value;
}

function nullableId(value: unknown, field: string): string | null {
  return value === null ? null : readCustomerId(value, field);
}

function parseFields(body: Record<string, unknown>): DealFields {
  const input: DealFields = {};
  if (body.title !== undefined) {
    input.title = readText(body.title, 'Title');
    if (!input.title) throw new BadRequestException('Title is required.');
  }
  if (body.currency !== undefined) input.currency = readCurrency(body.currency);
  if (body.value !== undefined)
    input.value = readMoney(body.value, input.currency);
  if (body.assigneeId !== undefined)
    input.assigneeId = nullableId(body.assigneeId, 'Assignee ID');
  if (body.companyId !== undefined)
    input.companyId = nullableId(body.companyId, 'Company ID');
  if (body.contactId !== undefined)
    input.contactId = nullableId(body.contactId, 'Contact ID');
  if (body.expectedCloseDate !== undefined) {
    input.expectedCloseDate =
      body.expectedCloseDate === null
        ? null
        : readDateOnly(body.expectedCloseDate, 'Expected close date');
  }
  return input;
}

export function readDealCreate(value: unknown): DealCreate {
  const body = readSalesObject(value, [...fields, 'stageId'], 'Deal data');
  const input = parseFields(body);
  if (!input.title || input.value === undefined || !input.currency) {
    throw new BadRequestException('Title, value and currency are required.');
  }
  return {
    ...input,
    title: input.title,
    value: input.value,
    currency: input.currency,
    stageId: readCustomerId(body.stageId, 'Stage ID'),
  };
}

export function readDealPatch(value: unknown): DealPatch {
  const body = readSalesObject(value, [...fields, 'version'], 'Deal data');
  const changes = parseFields(body);
  const version = readVersion(body.version);
  if (!Object.keys(changes).length)
    throw new BadRequestException('Provide at least one deal field.');
  return { version, changes };
}

export function readDealStage(value: unknown) {
  const body = readSalesObject(value, ['stageId', 'version'], 'Stage data');
  return {
    stageId: readCustomerId(body.stageId, 'Stage ID'),
    version: readVersion(body.version),
  };
}

export function readDealQuery(value: unknown): DealQuery {
  const query = readSalesObject(
    value,
    ['q', 'after', 'archived', 'stageId', 'status', 'currency', 'assigneeId'],
    'Deal filters',
  );
  if (
    query.archived !== undefined &&
    query.archived !== 'true' &&
    query.archived !== 'false'
  ) {
    throw new BadRequestException('archived must be true or false.');
  }
  const result: DealQuery = { archived: query.archived === 'true' };
  if (query.q !== undefined) {
    const q = readText(query.q, 'Search');
    if (q) result.q = q;
  }
  if (query.after !== undefined)
    result.after = readCustomerId(query.after, 'Cursor');
  if (query.stageId !== undefined)
    result.stageId = readCustomerId(query.stageId, 'Stage ID');
  if (query.assigneeId !== undefined)
    result.assigneeId = readCustomerId(query.assigneeId, 'Assignee ID');
  if (query.currency !== undefined)
    result.currency = readCurrency(query.currency);
  if (query.status !== undefined) {
    const status = stageKinds.find((kind) => kind === query.status);
    if (!status) throw new BadRequestException('Choose a valid deal status.');
    result.status = status;
  }
  return result;
}
