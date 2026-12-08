import { BadRequestException } from '@nestjs/common';
import {
  readNoteCreate,
  readTaskCreate,
  readWorkId,
  relatedFields,
  requireSingleRelatedRecord,
  type RelatedField,
  type RelatedIds,
} from '../work/work-input.js';
import { MAX_NOTE_LENGTH, MAX_TASKS, boundedText } from './copilot-provider.js';

function readObject(value: unknown, fields: readonly string[]) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !fields.includes(key))
  ) {
    throw new BadRequestException('Unexpected or invalid Copilot fields.');
  }
  return value as Record<string, unknown>;
}

export function readProcessRequest(value: unknown) {
  const { note, related } = readObject(value, ['note', 'related']);
  if (!boundedText(note, MAX_NOTE_LENGTH)) {
    throw new BadRequestException(
      `Meeting notes must contain 1 to ${MAX_NOTE_LENGTH} characters of valid text.`,
    );
  }
  const links: Partial<RelatedIds> = {};
  if (related !== undefined) {
    const fields = readObject(related, relatedFields);
    for (const field of relatedFields) {
      if (fields[field] !== undefined) {
        links[field] = readWorkId(fields[field], 'Related record ID');
      }
    }
  }
  requireSingleRelatedRecord(links);
  const relatedField = relatedFields.find(
    (field) => links[field] !== undefined,
  );
  const relatedId = relatedField && links[relatedField];
  const relation: { field: RelatedField; id: string } | null =
    relatedField && relatedId ? { field: relatedField, id: relatedId } : null;
  return { note: note.trim(), relation };
}

export function readApprovalRequest(value: unknown) {
  const body = readObject(value, ['approvalKey', 'tasks', 'note']);
  const approvalKey = readWorkId(body.approvalKey, 'Approval key');
  if (!Array.isArray(body.tasks) || body.tasks.length > MAX_TASKS) {
    throw new BadRequestException('Select up to eight suggested tasks.');
  }
  const indexes = new Set<number>();
  const tasks = body.tasks.map((value: unknown) => {
    const { index, ...fields } = readObject(value, [
      'index',
      'title',
      'description',
      'priority',
      'dueDate',
      'assigneeId',
    ]);
    if (
      typeof index !== 'number' ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= MAX_TASKS ||
      indexes.has(index)
    ) {
      throw new BadRequestException('Select each suggested task at most once.');
    }
    indexes.add(index);
    if (
      !boundedText(fields.title, 120) ||
      !boundedText(fields.description, 1000, true) ||
      fields.priority === undefined ||
      fields.dueDate === undefined
    ) {
      throw new BadRequestException(
        'Confirm the task title, description, priority and due date.',
      );
    }
    return { index, fields: readTaskCreate(fields) };
  });
  const note =
    body.note === undefined
      ? null
      : readNoteCreate({
          ...readObject(body.note, ['body', 'assigneeId']),
          title: 'Meeting summary',
        });
  if (note && !boundedText(note.body, 1600)) {
    throw new BadRequestException(
      'Meeting summary must be at most 1600 characters.',
    );
  }
  if (!tasks.length && !note) {
    throw new BadRequestException('Select at least one record to save.');
  }
  return { approvalKey, tasks, note };
}
