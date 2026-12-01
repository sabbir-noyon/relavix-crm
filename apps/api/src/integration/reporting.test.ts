import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LeadStatus } from '../generated/prisma/enums.js';
import { startIntegrationApp, testDatabaseUrl } from './fixtures.js';

type Stage = { id: string; name: string; kind: 'OPEN' | 'WON' | 'LOST' };
type Overview = {
  period: {
    from: string | null;
    to: string | null;
    asOf: string;
    upcomingThrough: string;
  };
  leads: {
    active: number;
    archived: number;
    byStatus: { status: LeadStatus; count: number }[];
  };
  contacts: { active: number; archived: number };
  companies: { active: number; archived: number };
  deals: {
    open: number;
    won: number;
    lost: number;
    archived: number;
    byStage: (Stage & { count: number })[];
    byCurrency: { currency: string; openValue: string; wonValue: string }[];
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

const from = '2028-02-28';
const to = '2028-03-01';
const inclusive = new Date(`${from}T00:00:00.000Z`);
const exclusive = new Date(`${to}T00:00:00.000Z`);
const inside = new Date(exclusive.getTime() - 1);
const before = new Date(inclusive.getTime() - 1);

function offsetDay(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date;
}

test(
  'reconciles reporting snapshots against independently calculated PostgreSQL totals',
  { skip: !testDatabaseUrl, timeout: 90_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const alpha = await signup('Reporting Alpha');
    const beta = await signup('Reporting Beta');
    const root = `/organizations/${alpha.organizationId}`;
    const foreignReport = `/organizations/${beta.organizationId}/reports/overview`;
    const report = `${root}/reports/overview`;
    const actor = { cookie: alpha.cookie };
    const other = { cookie: beta.cookie };
    const { data: empty, headers } = await request<Overview>(
      'GET',
      report,
      200,
      actor,
    );
    assert.equal(headers.get('cache-control'), 'no-store');
    assert.deepEqual(
      empty.leads.byStatus.map(({ count }) => count),
      [0, 0, 0, 0],
    );
    assert.deepEqual(empty.contacts, { active: 0, archived: 0 });
    assert.deepEqual(empty.companies, { active: 0, archived: 0 });
    assert.deepEqual(empty.deals, {
      open: 0,
      won: 0,
      lost: 0,
      archived: 0,
      byStage: [],
      byCurrency: [],
    });
    assert.deepEqual(empty.tasks, {
      open: 0,
      done: 0,
      archived: 0,
      overdue: 0,
      upcoming: 0,
      unscheduled: 0,
    });
    assert.equal(
      empty.period.upcomingThrough,
      offsetDay(empty.period.asOf, 7).toISOString().slice(0, 10),
    );
    assert.equal(
      await client.pipeline.count({
        where: { organizationId: alpha.organizationId },
      }),
      0,
    );

    const { data: pipeline } = await request<{ stages: Stage[] }>(
      'GET',
      `${root}/pipeline`,
      200,
      actor,
    );
    const [prospecting, qualified, proposal, won, lost] = pipeline.stages;
    assert.ok(prospecting && qualified && proposal && won && lost);
    const owner = await client.membership.findUniqueOrThrow({
      where: {
        organizationId_userId: {
          organizationId: alpha.organizationId,
          userId: alpha.userId,
        },
      },
    });
    const foreign = await client.membership.findUniqueOrThrow({
      where: {
        organizationId_userId: {
          organizationId: beta.organizationId,
          userId: beta.userId,
        },
      },
    });
    const record = { organizationId: alpha.organizationId, createdAt: inside };
    const assigneeId = owner.id;
    const asOf = empty.period.asOf;
    await client.$transaction(async (db) => {
      // Prisma sends model DateTime inputs without an offset. Seed UTC instants
      // explicitly while leaving the API pool on the server's normal time zone.
      await db.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
      await db.lead.createMany({
        data: [
          {
            ...record,
            name: 'Exact lower boundary',
            createdAt: inclusive,
            assigneeId,
          },
          { ...record, name: 'Qualified within cohort', status: 'QUALIFIED' },
          {
            ...record,
            name: 'Archived qualified',
            status: 'QUALIFIED',
            archivedAt: exclusive,
          },
          {
            ...record,
            name: 'Before lower boundary',
            createdAt: before,
            status: 'LOST',
          },
          {
            ...record,
            name: 'At upper boundary',
            createdAt: exclusive,
            status: 'LOST',
          },
          {
            ...record,
            organizationId: beta.organizationId,
            name: 'Foreign record',
          },
        ],
      });
      await db.contact.createMany({
        data: [
          { ...record, name: 'Active contact', assigneeId },
          { ...record, name: 'Archived contact', archivedAt: exclusive },
        ],
      });
      await db.company.createMany({
        data: [
          { ...record, name: 'First company', assigneeId },
          { ...record, name: 'Second company' },
        ],
      });
      await db.deal.createMany({
        data: [
          {
            ...record,
            title: 'Large open USD',
            value: '999999999999.99',
            currency: 'USD',
            stageId: prospecting.id,
            assigneeId,
          },
          {
            ...record,
            title: 'Small open USD',
            value: '0.02',
            currency: 'USD',
            stageId: qualified.id,
          },
          {
            ...record,
            title: 'Open EUR',
            value: '12.34',
            currency: 'EUR',
            stageId: prospecting.id,
          },
          {
            ...record,
            title: 'Won JPY',
            value: '1200.00',
            currency: 'JPY',
            stageId: won.id,
          },
          {
            ...record,
            title: 'Won USD',
            value: '0.10',
            currency: 'USD',
            stageId: won.id,
          },
          {
            ...record,
            title: 'Lost EUR',
            value: '58.00',
            currency: 'EUR',
            stageId: lost.id,
          },
          {
            ...record,
            title: 'Archived won',
            value: '100.00',
            currency: 'USD',
            stageId: won.id,
            archivedAt: exclusive,
          },
          {
            ...record,
            title: 'Open outside cohort',
            value: '1.00',
            currency: 'GBP',
            stageId: prospecting.id,
            createdAt: exclusive,
          },
        ],
      });
      await db.task.createMany({
        data: [
          {
            ...record,
            title: 'Overdue',
            dueDate: offsetDay(asOf, -1),
            assigneeId,
          },
          { ...record, title: 'Due today', dueDate: offsetDay(asOf, 0) },
          {
            ...record,
            title: 'At upcoming boundary',
            dueDate: offsetDay(asOf, 7),
          },
          {
            ...record,
            title: 'After upcoming boundary',
            dueDate: offsetDay(asOf, 8),
          },
          { ...record, title: 'Unscheduled' },
          {
            ...record,
            title: 'Completed past due',
            dueDate: offsetDay(asOf, -1),
            status: 'DONE',
          },
          {
            ...record,
            title: 'Archived past due',
            dueDate: offsetDay(asOf, -1),
            archivedAt: exclusive,
          },
        ],
      });
    });
    const range = `from=${from}&to=${to}`;
    const { data: overview } = await request<Overview>(
      'GET',
      `${report}?${range}`,
      200,
      actor,
    );
    assert.deepEqual(overview.period, {
      from,
      to,
      asOf,
      upcomingThrough: empty.period.upcomingThrough,
    });
    assert.deepEqual(overview.leads, {
      active: 2,
      archived: 1,
      byStatus: [
        { status: 'NEW', count: 1 },
        { status: 'CONTACTED', count: 0 },
        { status: 'QUALIFIED', count: 1 },
        { status: 'LOST', count: 0 },
      ],
    });
    assert.deepEqual(overview.contacts, { active: 1, archived: 1 });
    assert.deepEqual(overview.companies, { active: 2, archived: 0 });
    assert.deepEqual(overview.deals, {
      open: 3,
      won: 2,
      lost: 1,
      archived: 1,
      byStage: [prospecting, qualified, proposal, won, lost].map(
        ({ id, name, kind }, index) => ({
          id,
          name,
          kind,
          count: [2, 1, 0, 2, 1][index],
        }),
      ),
      byCurrency: [
        { currency: 'EUR', openValue: '12.34', wonValue: '0.00' },
        { currency: 'JPY', openValue: '0.00', wonValue: '1200.00' },
        { currency: 'USD', openValue: '1000000000000.01', wonValue: '0.10' },
      ],
    });
    assert.deepEqual(overview.tasks, {
      open: 5,
      done: 1,
      archived: 1,
      overdue: 1,
      upcoming: 2,
      unscheduled: 1,
    });
    const { data: filtered } = await request<Overview>(
      'GET',
      `${report}?${range}&leadStatus=QUALIFIED&dealStatus=WON&taskStatus=DONE`,
      200,
      actor,
    );
    assert.equal(filtered.leads.active, 1);
    assert.equal(filtered.leads.archived, 1);
    assert.equal(filtered.contacts.active, 1);
    assert.equal(filtered.deals.open, 0);
    assert.equal(filtered.deals.won, 2);
    assert.equal(filtered.deals.archived, 1);
    assert.deepEqual(filtered.deals.byCurrency, [
      { currency: 'JPY', openValue: '0.00', wonValue: '1200.00' },
      { currency: 'USD', openValue: '0.00', wonValue: '0.10' },
    ]);
    assert.deepEqual(filtered.tasks, {
      open: 0,
      done: 1,
      archived: 0,
      overdue: 0,
      upcoming: 0,
      unscheduled: 0,
    });
    const { data: assigned } = await request<Overview>(
      'GET',
      `${report}?${range}&assigneeId=${assigneeId}`,
      200,
      actor,
    );
    assert.equal(assigned.leads.active, 1);
    assert.equal(assigned.contacts.active, 1);
    assert.equal(assigned.companies.active, 1);
    assert.equal(assigned.tasks.overdue, 1);
    assert.deepEqual(assigned.deals.byCurrency, [
      { currency: 'USD', openValue: '999999999999.99', wonValue: '0.00' },
    ]);
    await request('GET', report, 401);
    await request('GET', report, 404, other);
    await request('GET', foreignReport, 404, actor);
    await request('GET', `${report}?assigneeId=${foreign.id}`, 404, actor);
    for (const query of [
      'from=2027-02-29',
      'from=0000-01-01',
      `from=${to}&to=${from}`,
      `from=${from}&to=${from}`,
      'leadStatus=UNKNOWN',
      'leadStatus=NEW&leadStatus=LOST',
      'dealStatus=ARCHIVED',
      'taskStatus=COMPLETED',
      'assigneeId=not-a-membership',
      'currency=USD',
    ]) {
      await request('GET', `${report}?${query}`, 400, actor);
    }
    const { data: foreignOverview } = await request<Overview>(
      'GET',
      `${foreignReport}?${range}`,
      200,
      other,
    );
    assert.equal(foreignOverview.leads.active, 1);
    assert.deepEqual(foreignOverview.deals.byCurrency, []);
    for (const role of ['MEMBER', 'ADMIN'] as const) {
      await client.membership.upsert({
        where: {
          organizationId_userId: {
            organizationId: alpha.organizationId,
            userId: beta.userId,
          },
        },
        create: {
          organizationId: alpha.organizationId,
          userId: beta.userId,
          role,
        },
        update: { role },
      });
      const { data: authorized } = await request<Overview>(
        'GET',
        `${report}?${range}`,
        200,
        other,
      );
      assert.deepEqual(authorized, overview);
    }
    await client.membership.delete({
      where: {
        organizationId_userId: {
          organizationId: alpha.organizationId,
          userId: beta.userId,
        },
      },
    });
    await request('GET', report, 404, other);
  },
);
