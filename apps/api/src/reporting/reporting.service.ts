import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { leadStatuses } from '../customers/customer-input.js';
import { Prisma } from '../generated/prisma/client.js';
import type { LeadStatus } from '../generated/prisma/enums.js';
import { OrganizationAccess } from '../organizations/organization-access.js';
import type { DealCurrency } from '../sales/deal-input.js';
import type { ReportFilters } from './reporting-input.js';

interface ArchiveCounts {
  active: bigint;
  archived: bigint;
}

interface CustomerCounts {
  contacts: bigint;
  archivedContacts: bigint;
  companies: bigint;
  archivedCompanies: bigint;
}

interface DealAggregate extends ArchiveCounts {
  stageId: string | null;
  currency: DealCurrency | null;
  openValue: string | null;
  wonValue: string | null;
}

interface TaskAggregate {
  asOf: string;
  upcomingThrough: string;
  open: bigint;
  done: bigint;
  archived: bigint;
  overdue: bigint;
  upcoming: bigint;
  unscheduled: bigint;
}

function currencyTotal(currency: DealCurrency, value: string | null): string {
  const total = value ?? '0.00';
  return currency === 'JPY' ? total.split('.')[0]! : total;
}

function reportScope(organizationId: string, filters: ReportFilters) {
  const predicates = [Prisma.sql`organization_id = ${organizationId}::uuid`];
  if (filters.from !== null) {
    predicates.push(
      Prisma.sql`created_at >= (${filters.from}::date::timestamp AT TIME ZONE 'UTC')`,
    );
  }
  if (filters.to !== null) {
    predicates.push(
      Prisma.sql`created_at < (${filters.to}::date::timestamp AT TIME ZONE 'UTC')`,
    );
  }
  if (filters.assigneeId !== undefined) {
    predicates.push(Prisma.sql`assignee_id = ${filters.assigneeId}::uuid`);
  }
  return Prisma.join(predicates, ' AND ');
}

async function summarizeLeads(
  db: Prisma.TransactionClient,
  scope: Prisma.Sql,
  status: ReportFilters['leadStatus'],
) {
  const rows = await db.$queryRaw<(ArchiveCounts & { status: LeadStatus })[]>`
    SELECT status, COUNT(*) FILTER (WHERE archived_at IS NULL) AS active,
      COUNT(*) FILTER (WHERE archived_at IS NOT NULL) AS archived
    FROM leads
    WHERE ${scope}
      ${status === undefined ? Prisma.empty : Prisma.sql`AND status = ${status}::lead_status`}
    GROUP BY status
  `;
  const byStatus = leadStatuses.map((leadStatus) => ({
    status: leadStatus,
    count: Number(rows.find((row) => row.status === leadStatus)?.active ?? 0),
  }));
  return {
    active: byStatus.reduce((count, row) => count + row.count, 0),
    archived: rows.reduce((count, row) => count + Number(row.archived), 0),
    byStatus,
  };
}

async function summarizeCustomers(
  db: Prisma.TransactionClient,
  scope: Prisma.Sql,
) {
  const [counts] = await db.$queryRaw<[CustomerCounts]>`
    SELECT contacts.active AS contacts, contacts.archived AS "archivedContacts",
      companies.active AS companies, companies.archived AS "archivedCompanies"
    FROM (
      SELECT COUNT(*) FILTER (WHERE archived_at IS NULL) AS active,
        COUNT(*) FILTER (WHERE archived_at IS NOT NULL) AS archived
      FROM contacts WHERE ${scope}
    ) AS contacts
    CROSS JOIN (
      SELECT COUNT(*) FILTER (WHERE archived_at IS NULL) AS active,
        COUNT(*) FILTER (WHERE archived_at IS NOT NULL) AS archived
      FROM companies WHERE ${scope}
    ) AS companies
  `;
  return {
    contacts: {
      active: Number(counts.contacts),
      archived: Number(counts.archivedContacts),
    },
    companies: {
      active: Number(counts.companies),
      archived: Number(counts.archivedCompanies),
    },
  };
}

async function summarizeDeals(
  db: Prisma.TransactionClient,
  organizationId: string,
  scope: Prisma.Sql,
  status: ReportFilters['dealStatus'],
) {
  const stages = await db.pipelineStage.findMany({
    where: { organizationId },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true, kind: true },
  });
  const rows = await db.$queryRaw<DealAggregate[]>`
    WITH selected_deals AS (
      SELECT organization_id, stage_id, currency, value, archived_at
      FROM deals WHERE ${scope}
    )
    SELECT d.stage_id AS "stageId", d.currency,
      COUNT(*) FILTER (WHERE d.archived_at IS NULL) AS active,
      COUNT(*) FILTER (WHERE d.archived_at IS NOT NULL) AS archived,
      SUM(d.value) FILTER (WHERE d.archived_at IS NULL AND s.kind = 'OPEN')::text AS "openValue",
      SUM(d.value) FILTER (WHERE d.archived_at IS NULL AND s.kind = 'WON')::text AS "wonValue"
    FROM selected_deals d
    JOIN pipeline_stages s ON s.organization_id = d.organization_id AND s.id = d.stage_id
    ${status === undefined ? Prisma.empty : Prisma.sql`WHERE s.kind = ${status}::pipeline_stage_kind`}
    GROUP BY GROUPING SETS ((d.stage_id), (d.currency))
    ORDER BY d.currency
  `;
  const byStage = stages.map((stage) => ({
    ...stage,
    count: Number(rows.find((row) => row.stageId === stage.id)?.active ?? 0),
  }));
  const byCurrency = rows.flatMap(({ currency, openValue, wonValue }) =>
    currency !== null && (openValue !== null || wonValue !== null)
      ? [
          {
            currency,
            openValue: currencyTotal(currency, openValue),
            wonValue: currencyTotal(currency, wonValue),
          },
        ]
      : [],
  );
  const totals = { OPEN: 0, WON: 0, LOST: 0 };
  for (const stage of byStage) totals[stage.kind] += stage.count;
  return {
    open: totals.OPEN,
    won: totals.WON,
    lost: totals.LOST,
    archived: rows.reduce(
      (count, row) => count + (row.stageId === null ? 0 : Number(row.archived)),
      0,
    ),
    byStage,
    byCurrency,
  };
}

async function summarizeTasks(
  db: Prisma.TransactionClient,
  scope: Prisma.Sql,
  status: ReportFilters['taskStatus'],
) {
  const [row] = await db.$queryRaw<[TaskAggregate]>`
    WITH calendar AS (
      SELECT (transaction_timestamp() AT TIME ZONE 'UTC')::date AS today
    )
    SELECT to_char(today, 'YYYY-MM-DD') AS "asOf",
      to_char(today + 7, 'YYYY-MM-DD') AS "upcomingThrough", counts.*
    FROM calendar
    CROSS JOIN LATERAL (
      SELECT
        COUNT(*) FILTER (WHERE archived_at IS NULL AND status = 'OPEN') AS open,
        COUNT(*) FILTER (WHERE archived_at IS NULL AND status = 'DONE') AS done,
        COUNT(*) FILTER (WHERE archived_at IS NOT NULL) AS archived,
        COUNT(*) FILTER (WHERE archived_at IS NULL AND status = 'OPEN' AND due_date < today) AS overdue,
        COUNT(*) FILTER (WHERE archived_at IS NULL AND status = 'OPEN' AND due_date BETWEEN today AND today + 7) AS upcoming,
        COUNT(*) FILTER (WHERE archived_at IS NULL AND status = 'OPEN' AND due_date IS NULL) AS unscheduled
      FROM tasks
      WHERE ${scope}
        ${status === undefined ? Prisma.empty : Prisma.sql`AND status = ${status}::task_status`}
    ) AS counts
  `;
  return {
    asOf: row.asOf,
    upcomingThrough: row.upcomingThrough,
    tasks: {
      open: Number(row.open),
      done: Number(row.done),
      archived: Number(row.archived),
      overdue: Number(row.overdue),
      upcoming: Number(row.upcoming),
      unscheduled: Number(row.unscheduled),
    },
  };
}

@Injectable()
export class ReportingService {
  constructor(
    @Inject(OrganizationAccess) private readonly access: OrganizationAccess,
  ) {}

  getOverview(organizationId: string, actorId: string, filters: ReportFilters) {
    return this.access.read(organizationId, actorId, async (db) => {
      if (filters.assigneeId !== undefined) {
        const member = await db.membership.findUnique({
          where: {
            organizationId_id: { organizationId, id: filters.assigneeId },
          },
          select: { id: true },
        });
        if (!member) throw new NotFoundException('Assignee not found.');
      }
      const scope = reportScope(organizationId, filters);
      const leads = await summarizeLeads(db, scope, filters.leadStatus);
      const customers = await summarizeCustomers(db, scope);
      const deals = await summarizeDeals(
        db,
        organizationId,
        scope,
        filters.dealStatus,
      );
      const { asOf, upcomingThrough, tasks } = await summarizeTasks(
        db,
        scope,
        filters.taskStatus,
      );
      return {
        period: { from: filters.from, to: filters.to, asOf, upcomingThrough },
        leads,
        ...customers,
        deals,
        tasks,
      };
    });
  }
}
