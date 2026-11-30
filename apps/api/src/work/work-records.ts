import type { Prisma } from '../generated/prisma/client.js';
import { relatedFields, type WorkKind, type WorkQuery } from './work-input.js';

const recordSummary = { id: true, name: true, archivedAt: true } as const;
const pageOrder = [{ createdAt: 'desc' }, { id: 'desc' }] as const;
export const taskInclude = {
  lead: { select: recordSummary },
  contact: { select: recordSummary },
  company: { select: recordSummary },
  deal: { select: { id: true, title: true, archivedAt: true } },
} as const;
export const noteInclude = {
  ...taskInclude,
  author: { select: { id: true, displayName: true } },
} as const;

type WorkRow =
  | Prisma.TaskGetPayload<{ include: typeof taskInclude }>
  | Prisma.NoteGetPayload<{ include: typeof noteInclude }>;

export type WorkScope = { organizationId: string; id: string };
export const workPageSize = 50;

export function workResponse(row: WorkRow) {
  return 'dueDate' in row
    ? { ...row, dueDate: row.dueDate?.toISOString().slice(0, 10) ?? null }
    : row;
}

export function findWork(
  db: Prisma.TransactionClient,
  kind: WorkKind,
  scope: WorkScope,
) {
  const where = { organizationId_id: scope };
  return kind === 'tasks'
    ? db.task.findUnique({ where, include: taskInclude })
    : db.note.findUnique({ where, include: noteInclude });
}

export function findWorkPage(
  db: Prisma.TransactionClient,
  kind: WorkKind,
  organizationId: string,
  query: WorkQuery,
  position?: { createdAt: Date; id: string },
  anchorId?: string,
) {
  const text = query.q
    ? {
        contains: query.q.replace(/[\\%_]/g, '\\$&'),
        mode: 'insensitive' as const,
      }
    : undefined;
  const common = {
    organizationId,
    archivedAt: query.archived ? { not: null } : null,
    ...(query.assigneeId && { assigneeId: query.assigneeId }),
    ...(anchorId && { id: anchorId }),
    ...(position && {
      createdAt: { lte: position.createdAt },
      AND: [
        {
          OR: [
            { createdAt: { lt: position.createdAt } },
            { id: { lt: position.id } },
          ],
        },
      ],
    }),
  };
  const options = {
    orderBy: [...pageOrder],
    take: anchorId ? 1 : workPageSize,
  };
  if (kind === 'tasks') {
    return db.task.findMany({
      ...options,
      where: {
        ...common,
        ...(text && { OR: [{ title: text }, { description: text }] }),
        ...(query.status && { status: query.status }),
        ...(query.priority && { priority: query.priority }),
        ...(query.dueBefore && { dueDate: { lt: query.dueBefore } }),
      },
      include: taskInclude,
    });
  }

  const relatedField = relatedFields.find(
    (field) => query[field] !== undefined,
  );
  return db.note.findMany({
    ...options,
    where: {
      ...common,
      ...(text && { OR: [{ title: text }, { body: text }] }),
      ...(relatedField && { [relatedField]: query[relatedField] }),
    },
    include: noteInclude,
  });
}
