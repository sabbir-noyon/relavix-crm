import console from 'node:console';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import process from 'node:process';
import { URL } from 'node:url';
import {
  accountDetails,
  contactNames,
  dealScenarios,
  firstNote,
  leadScenarios,
  namedCompanies,
  primaryOrganization,
  regionalCompanies,
  secondaryOrganization,
  supportedStageNames,
  walkthroughTitle,
} from './sample-workspace-data.mjs';

const sampleDatabase = 'relavix_crm_demo';
const sampleMarker = 'Relavix CRM isolated fictional workspace';
const browserOrigin = 'http://127.0.0.1:43100';
const seedDate = new Date();

class SampleError extends Error {}

function sampleConfiguration() {
  const databaseUrl = process.env.RELAVIX_SAMPLE_DATABASE_URL;
  const password = process.env.RELAVIX_SAMPLE_PASSWORD;
  const url = URL.parse(databaseUrl ?? '');
  if (
    process.env.NODE_ENV === 'production' ||
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    url.username !== 'relavix_crm_local' ||
    !url.password ||
    url.hostname !== '127.0.0.1' ||
    url.port !== '55432' ||
    url.pathname !== `/${sampleDatabase}` ||
    url.search ||
    url.hash
  ) {
    throw new SampleError(
      'Provide RELAVIX_SAMPLE_DATABASE_URL for the marked local fictional workspace.',
    );
  }
  if (!password || [...password].length < 16 || [...password].length > 128) {
    throw new SampleError(
      'Provide a distinct local RELAVIX_SAMPLE_PASSWORD (16 to 128 characters).',
    );
  }
  return { databaseUrl, password };
}

function dateOffset(days) {
  const today = new Date(seedDate);
  today.setUTCDate(today.getUTCDate() + days);
  return today.toISOString().slice(0, 10);
}

function apiRequest(base) {
  return async (method, path, expected, { body, cookie } = {}) => {
    const response = await globalThis.fetch(`${base}/api${path}`, {
      method,
      headers: {
        Origin: browserOrigin,
        'X-Relavix-Request': '1',
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(cookie && { Cookie: cookie }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      redirect: 'error',
      signal: globalThis.AbortSignal.timeout(8_000),
    });
    if (response.status !== expected) {
      await response.body?.cancel();
      throw new SampleError(
        `${method} ${path.split('?')[0]} returned ${response.status}; expected ${expected}.`,
      );
    }
    return {
      data: expected === 204 ? null : await response.json(),
      cookie: response.headers.get('set-cookie')?.split(';')[0],
    };
  };
}

async function register(request, details, password) {
  const response = await request('POST', '/auth/signup', 201, {
    body: { ...details, password },
  });
  return {
    email: details.email,
    cookie: response.cookie,
    organizationId: response.data.activeOrganizationId,
    membershipId: response.data.memberships[0].membershipId,
  };
}

function organizationApi(
  request,
  account,
  organizationId = account.organizationId,
) {
  const root = `/organizations/${organizationId}`;
  return async (method, path, expected, body) => {
    const { data } = await request(method, root + path, expected, {
      cookie: account.cookie,
      body,
    });
    return data;
  };
}

async function joinOrganization(request, api, recipient, organizationId, role) {
  const invitation = await api('POST', '/invitations', 201, {
    email: recipient.email,
    role,
  });
  const { data: joined } = await request('POST', '/invitations/accept', 200, {
    cookie: recipient.cookie,
    body: { token: invitation.token },
  });
  assert.equal(joined.organizationId, organizationId);
  const { data } = await request('GET', '/auth/session', 200, {
    cookie: recipient.cookie,
  });
  const membership = data.memberships.find(
    ({ organizationId: memberOrganization }) =>
      memberOrganization === organizationId,
  );
  assert.equal(
    membership?.role,
    role,
    'Invitation did not create the expected role.',
  );
  return membership.membershipId;
}

async function addPrimaryData(api, adminId, memberId) {
  for (const name of regionalCompanies) {
    await api('POST', '/companies', 201, { name });
  }

  const companies = [];
  for (const [index, [name, domain]] of namedCompanies.entries()) {
    companies.push(
      await api('POST', '/companies', 201, {
        name,
        website: `https://${domain}.example.test`,
        ...(index % 2 === 0 && { assigneeId: memberId }),
      }),
    );
  }

  const contacts = [];
  for (const [index, name] of contactNames.entries()) {
    contacts.push(
      await api('POST', '/contacts', 201, {
        name,
        email: `${name.toLowerCase().replace(' ', '.')}@example.test`,
        companyId: companies[index % companies.length].id,
        ...(index % 3 === 0 && { assigneeId: memberId }),
      }),
    );
  }

  for (const [name, company, status, source] of leadScenarios) {
    await api('POST', '/leads', 201, {
      name,
      status,
      source,
      companyId: companies[company].id,
      ...(status === 'QUALIFIED' && { assigneeId: adminId }),
    });
  }

  const { stages } = await api('GET', '/pipeline', 200);
  assert.deepEqual(
    stages.map(({ name }) => name),
    supportedStageNames,
  );
  const stageIds = new Map(stages.map(({ id, name }) => [name, id]));
  const deals = new Map();
  for (const [
    title,
    company,
    stage,
    currency,
    value,
    closeDays,
  ] of dealScenarios) {
    const deal = await api('POST', '/deals', 201, {
      title,
      stageId: stageIds.get('Prospecting'),
      currency,
      value,
      companyId: companies[company].id,
      contactId: contacts[company].id,
      expectedCloseDate: dateOffset(closeDays),
      ...(company % 2 === 0 && { assigneeId: memberId }),
    });
    const saved =
      stage === 'Prospecting'
        ? deal
        : await api('POST', `/deals/${deal.id}/stage`, 200, {
            stageId: stageIds.get(stage),
            version: deal.version,
          });
    deals.set(title, saved);
  }

  const primaryDeal = deals.get('Maple & Finch studio expansion');
  const delivery = deals.get('Bluewater control-room desks');
  const quote = deals.get('Juniper library furniture');
  const taskScenarios = [
    ['Send the updated finish schedule', primaryDeal.id, -2, 'HIGH', memberId],
    ['Confirm delivery window', delivery.id, 2, 'HIGH', adminId],
    ['File site survey photos', quote.id, 5, 'NORMAL', memberId],
    ['Check the seminar suite estimate', null, 6, 'LOW', null],
    ['Arrange sample collection', primaryDeal.id, null, 'NORMAL', null],
    ['Log approval from logistics', delivery.id, -4, 'NORMAL', adminId, true],
    ['Review reception requirements', null, -6, 'HIGH', memberId, true],
  ];
  for (const [
    title,
    dealId,
    dueDays,
    priority,
    assigneeId,
    completed,
  ] of taskScenarios) {
    const task = await api('POST', '/tasks', 201, {
      title,
      priority,
      ...(dealId && { dealId }),
      ...(dueDays !== null && { dueDate: dateOffset(dueDays) }),
      ...(assigneeId && { assigneeId }),
    });
    if (completed) {
      await api('PATCH', `/tasks/${task.id}`, 200, {
        status: 'DONE',
        version: task.version,
      });
    }
  }

  await api('POST', '/notes', 201, {
    title: 'Maple & Finch meeting notes',
    body: firstNote.replace('DATE', dateOffset(4)),
    dealId: primaryDeal.id,
    assigneeId: memberId,
  });
  await api('POST', '/notes', 201, {
    title: 'Library site survey',
    body: 'Confirm the aisle clearance with the facilities team before ordering shelving.',
    companyId: companies[1].id,
  });
  await api('POST', '/notes', 201, {
    title: 'Bluewater installation handoff',
    body: 'The customer plans a supervised Saturday installation. Confirm the receiving area before dispatch.',
    contactId: contacts[5].id,
  });
}

async function addSecondaryData(api) {
  const company = await api('POST', '/companies', 201, {
    name: 'Westlake Property Group',
    website: 'https://westlake-property.example.test',
  });
  const contact = await api('POST', '/contacts', 201, {
    name: 'Finley Rowe',
    email: 'finley.rowe@example.test',
    companyId: company.id,
  });
  await api('POST', '/leads', 201, {
    name: 'Westlake maintenance enquiry',
    companyId: company.id,
    source: 'Referral',
    status: 'CONTACTED',
  });
  const { stages } = await api('GET', '/pipeline', 200);
  const deal = await api('POST', '/deals', 201, {
    title: 'Westlake service contract',
    stageId: stages[0].id,
    companyId: company.id,
    contactId: contact.id,
    currency: 'EUR',
    value: '1700.50',
    expectedCloseDate: dateOffset(23),
  });
  await api('POST', '/tasks', 201, {
    title: 'Confirm the inspection address',
    dealId: deal.id,
    dueDate: dateOffset(3),
    priority: 'NORMAL',
  });
  await api('POST', '/notes', 201, {
    title: 'Westlake service planning',
    body: 'The facilities lead asked for a weekday inspection before sign-off.',
    companyId: company.id,
  });
}

async function verifySeed(primaryApi, secondaryApi, adminApi, memberApi) {
  const primary = await primaryApi('GET', '/reports/overview', 200);
  assert.equal(primary.companies.active, 54);
  assert.equal(primary.contacts.active, 10);
  assert.equal(primary.leads.active, 8);
  assert.equal(primary.deals.open, 7);
  assert.equal(primary.deals.won, 2);
  assert.equal(primary.deals.lost, 1);
  assert.deepEqual(
    primary.deals.byStage.map(({ count }) => count),
    [2, 3, 2, 2, 1],
  );
  assert.deepEqual(
    primary.deals.byCurrency.map(({ currency, openValue, wonValue }) => [
      currency,
      openValue,
      wonValue,
    ]),
    [
      ['BDT', '325000.00', '0.00'],
      ['EUR', '12300.75', '0.00'],
      ['GBP', '10000.00', '0.00'],
      ['JPY', '185000', '480000'],
      ['USD', '18750.00', '21500.75'],
    ],
  );
  assert.equal(primary.tasks.done, 2);
  assert.equal(primary.tasks.overdue, 1);
  assert.equal(primary.tasks.upcoming, 3);
  assert.equal(primary.tasks.unscheduled, 1);

  const page = await primaryApi('GET', '/companies', 200);
  assert.equal(page.length, 50);
  const after = await primaryApi(
    'GET',
    `/companies?after=${page.at(-1).id}`,
    200,
  );
  assert.equal(after.length, 4);
  assert.ok(after.every((record) => !page.some(({ id }) => record.id === id)));
  const secondary = await secondaryApi('GET', '/reports/overview', 200);
  assert.equal(secondary.companies.active, 1);
  assert.equal(secondary.deals.open, 1);
  const activity = await primaryApi('GET', '/activity', 200);
  assert.ok(activity.items.some(({ action }) => action === 'STAGE_CHANGED'));
  const audit = await primaryApi('GET', '/audit', 200);
  assert.ok(audit.items.some(({ action }) => action === 'INVITATION_ACCEPTED'));
  assert.ok(
    audit.items.some(({ action }) => action === 'ORGANIZATION_RENAMED'),
  );
  await adminApi('GET', '/audit', 200);
  await memberApi('GET', '/audit', 403);
}

async function seed(app, database, passwords, password, inspectOnly) {
  await database.$transaction(
    async (db) => {
      const [lock] =
        await db.$queryRaw`SELECT pg_try_advisory_xact_lock(38808, 1) AS acquired`;
      if (!lock?.acquired)
        throw new SampleError(
          'The fictional workspace is already being prepared.',
        );

      const expectedEmails = Object.values(accountDetails).map(
        ({ email }) => email,
      );
      const userCount = await db.user.count();
      const organizationCount = await db.organization.count();
      if (userCount > 0 || organizationCount > 0) {
        const expectedUserCount = await db.user.count({
          where: { email: { in: expectedEmails } },
        });
        const marker = await db.note.findFirst({
          where: {
            title: walkthroughTitle,
            organization: { name: primaryOrganization },
          },
          select: { id: true },
        });
        if (
          !marker ||
          organizationCount < 3 ||
          expectedUserCount !== expectedEmails.length
        ) {
          throw new SampleError(
            'The marked workspace contains unexpected or incomplete data. Inspect it before an explicit reset.',
          );
        }
        const owner = await db.user.findUnique({
          where: { email: accountDetails.owner.email },
          select: { passwordHash: true },
        });
        if (!(await passwords.verify(password, owner?.passwordHash))) {
          throw new SampleError(
            'The local passphrase does not match the existing fictional Owner account.',
          );
        }
        console.log(
          'Fictional workspace is already prepared. Existing records were preserved.',
        );
        return;
      }

      if (inspectOnly)
        throw new SampleError('No completed fictional workspace was found.');
      await app.listen(0, '127.0.0.1');
      const request = apiRequest(await app.getUrl());
      const sessions = [];
      try {
        const owner = await register(request, accountDetails.owner, password);
        sessions.push(owner.cookie);
        const admin = await register(request, accountDetails.admin, password);
        sessions.push(admin.cookie);
        const member = await register(request, accountDetails.member, password);
        sessions.push(member.cookie);
        const primaryApi = organizationApi(request, owner);
        const secondaryApi = organizationApi(request, admin);
        const adminApi = organizationApi(request, admin, owner.organizationId);
        const memberApi = organizationApi(
          request,
          member,
          owner.organizationId,
        );
        const adminId = await joinOrganization(
          request,
          primaryApi,
          admin,
          owner.organizationId,
          'ADMIN',
        );
        const memberId = await joinOrganization(
          request,
          primaryApi,
          member,
          owner.organizationId,
          'MEMBER',
        );
        await joinOrganization(
          request,
          secondaryApi,
          owner,
          admin.organizationId,
          'MEMBER',
        );
        await primaryApi('PATCH', '', 200, { name: primaryOrganization });
        await addPrimaryData(primaryApi, adminId, memberId);
        await addSecondaryData(secondaryApi);
        await verifySeed(primaryApi, secondaryApi, adminApi, memberApi);
        await primaryApi('POST', '/notes', 201, {
          title: walkthroughTitle,
          body: `This workspace contains fictional records for local review. Start with Maple & Finch Studio, follow the studio expansion deal, then compare reports in ${secondaryOrganization}. Copy the Maple & Finch meeting notes to review follow-up suggestions in Copilot.`,
        });
      } finally {
        for (const cookie of sessions) {
          await request('POST', '/auth/logout', 204, { cookie }).catch(() => {
            console.error('A fictional setup session could not be revoked.');
          });
        }
      }
      console.log('Prepared and verified the fictional workspace.');
    },
    { timeout: 120_000 },
  );
}

async function main() {
  const args = process.argv.slice(2);
  const inspectOnly = args.length === 1 && args[0] === '--verify';
  if (args.length && !inspectOnly)
    throw new SampleError(
      'Use --verify to check an existing fictional workspace.',
    );
  const { databaseUrl, password } = sampleConfiguration();
  process.env.AI_PROVIDER = 'rules';
  process.env.OPENAI_EXTERNAL_ENABLED = 'false';

  const requireApi = createRequire(
    new URL('../apps/api/package.json', import.meta.url),
  );
  requireApi('reflect-metadata');
  const { NestFactory } = requireApi('@nestjs/core');
  const { AppModule } = await import('../apps/api/dist/app.module.js');
  const { PasswordService } =
    await import('../apps/api/dist/auth/password.service.js');
  const { configureApp } = await import('../apps/api/dist/configure-app.js');
  const { DatabaseService } =
    await import('../apps/api/dist/database.service.js');
  const { validateEnvironment } =
    await import('../apps/api/dist/environment.js');
  const environment = validateEnvironment({
    DATABASE_URL: databaseUrl,
    APP_ORIGIN: browserOrigin,
  });
  const app = await NestFactory.create(AppModule.configure(environment), {
    logger: false,
    abortOnError: false,
  });
  try {
    const database = app.get(DatabaseService).client;
    const [target] = await database.$queryRaw`
      SELECT current_database() AS name, shobj_description(oid, 'pg_database') AS marker,
             host(inet_server_addr()) AS host, inet_server_port() AS port
      FROM pg_database WHERE datname = current_database()
    `;
    if (
      target?.name !== sampleDatabase ||
      target?.marker !== sampleMarker ||
      target?.host !== '127.0.0.1' ||
      target?.port !== 55432
    ) {
      throw new SampleError(
        'PostgreSQL did not verify the dedicated fictional workspace target.',
      );
    }
    configureApp(app, environment);
    await seed(app, database, app.get(PasswordService), password, inspectOnly);
    console.log(
      `Owner: ${accountDetails.owner.email}. Starting workspace: ${primaryOrganization}.`,
    );
  } finally {
    await app.close();
  }
}

try {
  await main();
} catch (error) {
  console.error(
    error instanceof SampleError || error instanceof assert.AssertionError
      ? error.message
      : 'Fictional workspace preparation failed. Verify the API build and the isolated PostgreSQL connection.',
  );
  process.exitCode = 1;
}
