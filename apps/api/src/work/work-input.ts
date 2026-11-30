import { BadRequestException } from '@nestjs/common';
import { readDateOnly, readVersion } from '../sales/sales-input.js';

export const taskStatuses = ['OPEN', 'DONE'] as const;
export const taskPriorities = ['LOW', 'NORMAL', 'HIGH'] as const;
export const relatedFields = [
  'leadId',
  'contactId',
  'companyId',
  'dealId',
] as const;

type TaskStatus = (typeof taskStatuses)[number];
type TaskPriority = (typeof taskPriorities)[number];
export type RelatedField = (typeof relatedFields)[number];
export type RelatedIds = Record<RelatedField, string | null>;
export type WorkKind = 'tasks' | 'notes';

interface WorkChanges extends Partial<RelatedIds> {
  title?: string;
  assigneeId?: string | null;
}
export interface TaskChanges extends WorkChanges {
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: Date | null;
}
export interface NoteChanges extends WorkChanges {
  body?: string;
}
export type TaskCreate = TaskChanges & { title: string };
export type NoteCreate = NoteChanges & { title: string; body: string };

export interface WorkQuery extends Partial<Record<RelatedField, string>> {
  archived: boolean;
  q?: string;
  after?: string;
  assigneeId?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueBefore?: Date;
}

const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const invalidText = /[\p{Cc}\p{Cs}]/u;
const commonFields = ['title', 'assigneeId', ...relatedFields];
const taskFields = [
  ...commonFields,
  'description',
  'status',
  'priority',
  'dueDate',
];
const noteFields = [...commonFields, 'body'];
const commonQuery = ['q', 'after', 'archived', 'assigneeId'];

export function readWorkId(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length !== 36 || !uuid.test(value)) {
    throw new BadRequestException(`${label} must be a UUID.`);
  }
  return value.toLowerCase();
}

function readObject(value: unknown, allowed: readonly string[], label: string) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException(`${label} must be an object.`);
  }
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new BadRequestException(`${label} contains an unexpected field.`);
  }
  return value as Record<string, unknown>;
}

function readText(
  value: unknown,
  label: string,
  max: number,
  multiline = false,
): string {
  if (typeof value !== 'string') {
    throw new BadRequestException(`${label} must be text.`);
  }
  const text = multiline ? value : value.trim();
  const validated = multiline ? text.replace(/[\r\n\t]/g, '') : value;
  if (text.length > max || invalidText.test(validated)) {
    throw new BadRequestException(
      `${label} must contain at most ${max} characters of valid text.`,
    );
  }
  return text;
}

function requiredText(
  value: unknown,
  label: string,
  max: number,
  multiline = false,
) {
  const text = readText(value, label, max, multiline);
  if (!text.trim()) throw new BadRequestException(`${label} is required.`);
  return text;
}

function readOption<T extends string>(
  value: unknown,
  label: string,
  options: readonly T[],
): T {
  const option = options.find((entry) => entry === value);
  if (!option) throw new BadRequestException(`${label} is invalid.`);
  return option;
}

export function requireSingleRelatedRecord(links: Partial<RelatedIds>): void {
  if (relatedFields.filter((field) => links[field] != null).length > 1) {
    throw new BadRequestException('Choose at most one related record.');
  }
}

function readCommon(body: Record<string, unknown>): WorkChanges {
  const fields: WorkChanges = {};
  if (body.title !== undefined)
    fields.title = requiredText(body.title, 'Title', 160);
  if (body.assigneeId !== undefined) {
    fields.assigneeId =
      body.assigneeId === null
        ? null
        : readWorkId(body.assigneeId, 'Assignee ID');
  }
  for (const field of relatedFields) {
    const value = body[field];
    if (value !== undefined)
      fields[field] = value === null ? null : readWorkId(value, field);
  }
  requireSingleRelatedRecord(fields);
  return fields;
}

function readTask(body: Record<string, unknown>): TaskChanges {
  const fields: TaskChanges = readCommon(body);
  if (body.description !== undefined) {
    if (body.description === null) fields.description = null;
    else {
      const description = readText(body.description, 'Description', 4000, true);
      fields.description = description.trim() ? description : null;
    }
  }
  if (body.status !== undefined)
    fields.status = readOption(body.status, 'Task status', taskStatuses);
  if (body.priority !== undefined)
    fields.priority = readOption(
      body.priority,
      'Task priority',
      taskPriorities,
    );
  if (body.dueDate !== undefined) {
    fields.dueDate =
      body.dueDate === null ? null : readDateOnly(body.dueDate, 'Due date');
  }
  return fields;
}

function readNote(body: Record<string, unknown>): NoteChanges {
  const fields: NoteChanges = readCommon(body);
  if (body.body !== undefined)
    fields.body = requiredText(body.body, 'Note body', 10000, true);
  return fields;
}

export function readTaskCreate(value: unknown): TaskCreate {
  const fields = readTask(readObject(value, taskFields, 'Task'));
  if (!fields.title) throw new BadRequestException('Title is required.');
  return { ...fields, title: fields.title };
}

export function readNoteCreate(value: unknown): NoteCreate {
  const fields = readNote(readObject(value, noteFields, 'Note'));
  if (!fields.title || fields.body === undefined) {
    throw new BadRequestException('Title and note body are required.');
  }
  return { ...fields, title: fields.title, body: fields.body };
}

export function readTaskPatch(value: unknown) {
  const body = readObject(value, [...taskFields, 'version'], 'Task');
  const version = readVersion(body.version);
  const fields = readTask(body);
  if (!Object.keys(fields).length)
    throw new BadRequestException('Provide a task field to update.');
  return { version, fields };
}

export function readNotePatch(value: unknown) {
  const body = readObject(value, [...noteFields, 'version'], 'Note');
  const version = readVersion(body.version);
  const fields = readNote(body);
  if (!Object.keys(fields).length)
    throw new BadRequestException('Provide a note field to update.');
  return { version, fields };
}

export function readWorkQuery(kind: WorkKind, value: unknown): WorkQuery {
  const extra =
    kind === 'tasks' ? ['status', 'priority', 'dueBefore'] : relatedFields;
  const query = readObject(value, [...commonQuery, ...extra], 'List filters');
  if (
    query.archived !== undefined &&
    query.archived !== 'true' &&
    query.archived !== 'false'
  ) {
    throw new BadRequestException('archived must be true or false.');
  }
  const filters: WorkQuery = { archived: query.archived === 'true' };
  if (query.q !== undefined) {
    const q = readText(query.q, 'Search', 120);
    if (q) filters.q = q;
  }
  if (query.after !== undefined)
    filters.after = readWorkId(query.after, 'Cursor');
  if (query.assigneeId !== undefined)
    filters.assigneeId = readWorkId(query.assigneeId, 'Assignee ID');
  if (query.status !== undefined)
    filters.status = readOption(query.status, 'Task status', taskStatuses);
  if (query.priority !== undefined)
    filters.priority = readOption(
      query.priority,
      'Task priority',
      taskPriorities,
    );
  if (query.dueBefore !== undefined)
    filters.dueBefore = readDateOnly(query.dueBefore, 'Due before');
  for (const field of relatedFields) {
    if (query[field] !== undefined)
      filters[field] = readWorkId(query[field], field);
  }
  requireSingleRelatedRecord(filters);
  return filters;
}
