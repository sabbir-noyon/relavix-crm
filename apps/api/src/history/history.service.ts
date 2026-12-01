import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { OrganizationAccess } from '../organizations/organization-access.js';
import { requireManager } from '../organizations/organization-policy.js';
import { auditEntityTypes, type AuditItem } from './audit-events.js';
import type {
  ActivityItem,
  ActivityQuery,
  ActivityType,
  HistoryQuery,
  HistorySource,
} from './history-input.js';

const activitySources = {
  c: { rank: 1, table: Prisma.sql`customer_activities` },
  s: { rank: 2, table: Prisma.sql`sales_activities` },
} as const;
type ActivitySource = keyof typeof activitySources;
type HistoryAnchor = { id: string; createdAt: Date };

const activityEntityTables: Record<ActivityType, Prisma.Sql> = {
  COMPANY: Prisma.sql`companies`,
  CONTACT: Prisma.sql`contacts`,
  LEAD: Prisma.sql`leads`,
  DEAL: Prisma.sql`deals`,
  TASK: Prisma.sql`tasks`,
  NOTE: Prisma.sql`notes`,
};

function dateRange({ from, to }: HistoryQuery): Prisma.Sql {
  return Prisma.sql`
    ${from ? Prisma.sql`AND created_at >= ${from.toISOString()}::timestamptz` : Prisma.empty}
    ${to ? Prisma.sql`AND created_at < ${to.toISOString()}::timestamptz` : Prisma.empty}
  `;
}

function activityConditions(
  organizationId: string,
  query: ActivityQuery,
): Prisma.Sql {
  return Prisma.sql`
    organization_id = ${organizationId}::uuid
    ${dateRange(query)}
    ${query.entityType ? Prisma.sql`AND entity_type = ${query.entityType}` : Prisma.empty}
    ${query.entityId ? Prisma.sql`AND entity_id = ${query.entityId}::uuid` : Prisma.empty}
  `;
}

function seekWithinSource(anchor: HistoryAnchor): Prisma.Sql {
  return Prisma.sql`
    AND (created_at, id) < (${anchor.createdAt.toISOString()}::timestamptz, ${anchor.id}::uuid)
  `;
}

function seekActivity(
  source: ActivitySource,
  anchor: (HistoryAnchor & { source: ActivitySource }) | null,
): Prisma.Sql {
  if (!anchor) return Prisma.empty;
  if (source === anchor.source) return seekWithinSource(anchor);

  // At the cursor's time, a lower-ranked source follows a higher-ranked one.
  const at = anchor.createdAt.toISOString();
  return activitySources[source].rank < activitySources[anchor.source].rank
    ? Prisma.sql`AND created_at <= ${at}::timestamptz`
    : Prisma.sql`AND created_at < ${at}::timestamptz`;
}

function activityBranch(
  source: ActivitySource,
  conditions: Prisma.Sql,
  seek: Prisma.Sql,
  limit: number,
): Prisma.Sql {
  const { table, rank } = activitySources[source];
  const stageColumns =
    source === 's'
      ? Prisma.sql`from_stage_id, to_stage_id`
      : Prisma.sql`NULL::uuid AS from_stage_id, NULL::uuid AS to_stage_id`;

  return Prisma.sql`(
    SELECT organization_id, id, actor_id, entity_type, entity_id, action, created_at,
           ${stageColumns}, ${rank}::int AS source_rank
    FROM ${table}
    WHERE ${conditions} ${seek}
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit}
  )`;
}

function historyPage<T extends { id: string }>(
  rows: T[],
  limit: number,
  source: (item: T) => HistorySource,
) {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > limit && last ? `${source(last)}.${last.id}` : null,
  };
}

@Injectable()
export class HistoryService {
  constructor(
    @Inject(OrganizationAccess) private readonly access: OrganizationAccess,
  ) {}

  activity(organizationId: string, userId: string, query: ActivityQuery) {
    return this.access.read(organizationId, userId, async (db) => {
      if (query.entityId && query.entityType) {
        const record = await db.$queryRaw<{ id: string }[]>`
          SELECT id FROM ${activityEntityTables[query.entityType]}
          WHERE organization_id = ${organizationId}::uuid AND id = ${query.entityId}::uuid
        `;
        if (!record.length) throw new NotFoundException('Record not found');
      }

      const conditions = activityConditions(organizationId, query);
      let anchor: (HistoryAnchor & { source: ActivitySource }) | null = null;
      if (query.after && query.after.source !== 'a') {
        const { id, source } = query.after;
        const [cursor] = await db.$queryRaw<HistoryAnchor[]>`
          SELECT id, created_at AT TIME ZONE 'UTC' AS "createdAt"
          FROM ${activitySources[source].table}
          WHERE ${conditions} AND id = ${id}::uuid
        `;
        if (!cursor) throw new NotFoundException('Activity cursor not found');
        anchor = { ...cursor, source };
      }

      const customer = activityBranch(
        'c',
        conditions,
        seekActivity('c', anchor),
        query.limit + 1,
      );
      const sales = activityBranch(
        's',
        conditions,
        seekActivity('s', anchor),
        query.limit + 1,
      );
      const rows = await db.$queryRaw<
        (ActivityItem & { sourceRank: number })[]
      >`
        WITH page AS (
          SELECT * FROM (${customer} UNION ALL ${sales}) AS activities
          ORDER BY created_at DESC, source_rank DESC, id DESC
          LIMIT ${query.limit + 1}
        )
        SELECT page.id, page.entity_type AS "entityType", page.entity_id AS "entityId",
               page.action, page.created_at AT TIME ZONE 'UTC' AS "createdAt",
               page.source_rank AS "sourceRank",
               json_build_object('id', actor.id, 'displayName', actor.display_name) AS actor,
               CASE WHEN from_stage.id IS NOT NULL
                 THEN json_build_object('id', from_stage.id, 'name', from_stage.name)
               END AS "fromStage",
               CASE WHEN to_stage.id IS NOT NULL
                 THEN json_build_object('id', to_stage.id, 'name', to_stage.name)
               END AS "toStage"
        FROM page
        JOIN users AS actor ON actor.id = page.actor_id
        LEFT JOIN pipeline_stages AS from_stage
          ON from_stage.organization_id = page.organization_id AND from_stage.id = page.from_stage_id
        LEFT JOIN pipeline_stages AS to_stage
          ON to_stage.organization_id = page.organization_id AND to_stage.id = page.to_stage_id
        ORDER BY page.created_at DESC, page.source_rank DESC, page.id DESC
      `;

      const page = historyPage(rows, query.limit, ({ sourceRank }) =>
        sourceRank === 1 ? 'c' : 's',
      );
      return {
        ...page,
        items: page.items.map(
          ({
            id,
            entityId,
            entityType,
            action,
            createdAt,
            actor,
            fromStage,
            toStage,
          }) => ({
            id,
            entityId,
            entityType,
            action,
            createdAt,
            actor,
            fromStage,
            toStage,
          }),
        ),
      };
    });
  }

  audit(organizationId: string, userId: string, query: HistoryQuery) {
    return this.access.read(organizationId, userId, async (db, membership) => {
      requireManager(membership.role);
      const conditions = Prisma.sql`organization_id = ${organizationId}::uuid ${dateRange(query)}`;
      let seek = Prisma.empty;
      if (query.after) {
        const [anchor] = await db.$queryRaw<HistoryAnchor[]>`
          SELECT id, created_at AT TIME ZONE 'UTC' AS "createdAt" FROM audit_events
          WHERE ${conditions} AND id = ${query.after.id}::uuid
        `;
        if (!anchor) throw new NotFoundException('Audit cursor not found');
        seek = seekWithinSource(anchor);
      }

      const rows = await db.$queryRaw<Omit<AuditItem, 'entityType'>[]>`
        WITH page AS (
          SELECT id, entity_id, action, actor_id, created_at,
                 previous_role, new_role, cleared_assignments
          FROM audit_events
          WHERE ${conditions} ${seek}
          ORDER BY created_at DESC, id DESC
          LIMIT ${query.limit + 1}
        )
        SELECT page.id, page.entity_id AS "entityId", page.action::text,
               page.created_at AT TIME ZONE 'UTC' AS "createdAt",
               page.previous_role::text AS "previousRole",
               page.new_role::text AS "newRole", page.cleared_assignments AS "clearedAssignments",
               json_build_object('id', actor.id, 'displayName', actor.display_name) AS actor
        FROM page
        JOIN users AS actor ON actor.id = page.actor_id
        ORDER BY page.created_at DESC, page.id DESC
      `;
      return historyPage(
        rows.map((row) => ({
          ...row,
          entityType: auditEntityTypes[row.action],
        })),
        query.limit,
        () => 'a',
      );
    });
  }
}
