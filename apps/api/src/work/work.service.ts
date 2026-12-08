import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { MembershipRole } from '../generated/prisma/enums.js';
import { OrganizationAccess } from '../organizations/organization-access.js';
import { requireManager } from '../organizations/organization-policy.js';
import {
  type NoteChanges,
  type NoteCreate,
  type TaskChanges,
  type TaskCreate,
  type WorkKind,
  type WorkQuery,
} from './work-input.js';
import {
  findWork,
  findWorkPage,
  noteInclude,
  taskInclude,
  workResponse,
  type WorkScope,
} from './work-records.js';
import {
  initialWorkAssignee,
  requireWorkAssignee,
  requireWorkEdit,
  requireWorkRelations,
  requireWorkVersion,
} from './work-relations.js';

type WorkCreate =
  { kind: 'tasks'; fields: TaskCreate } | { kind: 'notes'; fields: NoteCreate };
type WorkEdit = { version: number } & (
  | { kind: 'tasks'; fields: TaskChanges }
  | { kind: 'notes'; fields: NoteChanges }
);
type WorkAction = 'CREATED' | 'UPDATED' | 'ARCHIVED' | 'RESTORED';

async function requireWork(
  db: Prisma.TransactionClient,
  kind: WorkKind,
  scope: WorkScope,
) {
  const row = await findWork(db, kind, scope);
  if (!row) throw new NotFoundException('Record not found.');
  return row;
}

async function recordActivity(
  db: Prisma.TransactionClient,
  kind: WorkKind,
  { organizationId, id: entityId }: WorkScope,
  actorId: string,
  action: WorkAction,
): Promise<void> {
  await db.salesActivity.create({
    data: {
      organizationId,
      actorId,
      entityId,
      entityType: kind === 'tasks' ? 'TASK' : 'NOTE',
      action,
    },
  });
}

@Injectable()
export class WorkService {
  constructor(
    @Inject(OrganizationAccess) private readonly access: OrganizationAccess,
  ) {}

  list(
    kind: WorkKind,
    organizationId: string,
    actorId: string,
    query: WorkQuery,
  ) {
    return this.access.read(organizationId, actorId, async (db) => {
      if (!query.after) {
        const rows = await findWorkPage(db, kind, organizationId, query);
        return rows.map(workResponse);
      }
      const [anchor] = await findWorkPage(
        db,
        kind,
        organizationId,
        query,
        undefined,
        query.after,
      );
      if (!anchor) throw new NotFoundException('Cursor not found.');
      const rows = await findWorkPage(db, kind, organizationId, query, anchor);
      return rows.map(workResponse);
    });
  }

  get(kind: WorkKind, scope: WorkScope, actorId: string) {
    return this.access.read(scope.organizationId, actorId, async (db) =>
      workResponse(await requireWork(db, kind, scope)),
    );
  }

  create(organizationId: string, actorId: string, input: WorkCreate) {
    return this.access.mutate(organizationId, actorId, (db, actor) =>
      this.createInTransaction(db, organizationId, actorId, actor, input),
    );
  }

  async createInTransaction(
    db: Prisma.TransactionClient,
    organizationId: string,
    actorId: string,
    actor: { id: string; role: MembershipRole },
    input: WorkCreate,
  ) {
    const assigneeId = initialWorkAssignee(actor, input.fields.assigneeId);
    if (actor.role !== 'MEMBER')
      await requireWorkAssignee(db, organizationId, assigneeId);
    await requireWorkRelations(db, organizationId, input.fields);
    const ownership = { organizationId, assigneeId };
    const row =
      input.kind === 'tasks'
        ? await db.task.create({
            data: { ...input.fields, ...ownership },
            include: taskInclude,
          })
        : await db.note.create({
            data: { ...input.fields, ...ownership, authorId: actorId },
            include: noteInclude,
          });
    await recordActivity(
      db,
      input.kind,
      { organizationId, id: row.id },
      actorId,
      'CREATED',
    );
    return workResponse(row);
  }

  update(scope: WorkScope, actorId: string, input: WorkEdit) {
    return this.access.mutate(
      scope.organizationId,
      actorId,
      async (db, actor) => {
        const existing = await requireWork(db, input.kind, scope);
        requireWorkEdit(actor, existing, input.fields.assigneeId);
        requireWorkVersion(existing.version, input.version);
        if (existing.archivedAt)
          throw new ConflictException('Restore this record before editing it.');
        if (input.fields.assigneeId !== existing.assigneeId) {
          await requireWorkAssignee(
            db,
            scope.organizationId,
            input.fields.assigneeId,
          );
        }
        await requireWorkRelations(
          db,
          scope.organizationId,
          input.fields,
          existing,
        );

        const where = { organizationId_id: scope, version: input.version };
        const version = { increment: 1 };
        const row =
          input.kind === 'tasks'
            ? await db.task.update({
                where,
                data: { ...input.fields, version },
                include: taskInclude,
              })
            : await db.note.update({
                where,
                data: { ...input.fields, version },
                include: noteInclude,
              });
        await recordActivity(db, input.kind, scope, actorId, 'UPDATED');
        return workResponse(row);
      },
    );
  }

  setArchived(
    kind: WorkKind,
    scope: WorkScope,
    actorId: string,
    version: number,
    archived: boolean,
  ) {
    return this.access.mutate(
      scope.organizationId,
      actorId,
      async (db, actor) => {
        requireManager(actor.role);
        const existing = await requireWork(db, kind, scope);
        requireWorkVersion(existing.version, version);
        if (Boolean(existing.archivedAt) === archived)
          return workResponse(existing);

        const where = { organizationId_id: scope, version };
        const data = {
          archivedAt: archived ? new Date() : null,
          version: { increment: 1 },
        };
        const row =
          kind === 'tasks'
            ? await db.task.update({ where, data, include: taskInclude })
            : await db.note.update({ where, data, include: noteInclude });
        await recordActivity(
          db,
          kind,
          scope,
          actorId,
          archived ? 'ARCHIVED' : 'RESTORED',
        );
        return workResponse(row);
      },
    );
  }
}
