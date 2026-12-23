import assert from 'node:assert/strict';
import console from 'node:console';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import process from 'node:process';
import { pathToFileURL, URL } from 'node:url';
import { validateNeonRuntimeUrl } from '../infra/hosted-edge.mjs';

const databaseName = 'relavix_crm_hosted';
const databaseMarker = 'Relavix CRM isolated hosted fictional preview';
const runtimeRole = 'relavix_runtime';
const browserOrigin = 'http://127.0.0.1:43100';
const ownerEmail = 'hosted-owner@example.test';
const reviewerEmail = 'hosted-reviewer@example.test';
const isolationEmail = 'hosted-isolation@example.test';
const organizationName = 'Alder & Finch Studio';
const isolationName = 'Westlake Service Lab';
const completionNote = 'Hosted workspace walkthrough';

class FixtureError extends Error {}

export function readHostedFixtureEnvironment(env) {
  const databaseUrl = env.RELAVIX_HOSTED_FIXTURE_DATABASE_URL;
  try {
    validateNeonRuntimeUrl(databaseUrl);
  } catch {
    throw new FixtureError(
      'Provide a direct certificate-verified Neon connection for the hosted fixture runtime role.',
    );
  }

  const ownerPassword = env.RELAVIX_HOSTED_OWNER_PASSWORD;
  const reviewerPassword = env.RELAVIX_HOSTED_REVIEWER_PASSWORD;
  const acceptable = (value) =>
    typeof value === 'string' && /^[\x21-\x7e]{20,128}$/.test(value);
  if (
    !acceptable(ownerPassword) ||
    !acceptable(reviewerPassword) ||
    ownerPassword === reviewerPassword
  ) {
    throw new FixtureError(
      'Provide distinct owner and reviewer passphrases of 20 to 128 printable non-space ASCII characters.',
    );
  }

  return { databaseUrl, ownerPassword, reviewerPassword };
}

function requestApi(base) {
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
      signal: globalThis.AbortSignal.timeout(12_000),
    });
    if (response.status !== expected) {
      await response.body?.cancel();
      throw new FixtureError(
        `${method} ${path} returned ${response.status}, expected ${expected}.`,
      );
    }
    const session = response.headers.get('set-cookie')?.split(';')[0];
    return {
      data: response.status === 204 ? null : await response.json(),
      cookie: session,
    };
  };
}

function organizationApi(request, cookie, id) {
  return async (method, path, expected, body) =>
    (
      await request(method, `/organizations/${id}${path}`, expected, {
        body,
        cookie,
      })
    ).data;
}

function dayOffset(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function addFictionalRecords(api, reviewerId) {
  const company = await api('POST', '/companies', 201, {
    name: 'Alder & Finch Interiors',
    website: 'https://alder-finch.example.test',
  });
  const contact = await api('POST', '/contacts', 201, {
    name: 'Casey Morgan',
    email: 'casey.morgan@example.test',
    companyId: company.id,
  });
  await api('POST', '/leads', 201, {
    name: 'Alder studio refit inquiry',
    status: 'QUALIFIED',
    source: 'Referral',
    companyId: company.id,
    assigneeId: reviewerId,
  });
  const { stages } = await api('GET', '/pipeline', 200);
  const prospecting = stages.find(({ name }) => name === 'Prospecting');
  const proposal = stages.find(({ name }) => name === 'Proposal');
  const won = stages.find(({ name }) => name === 'Won');
  assert.ok(prospecting && proposal && won);
  const deal = await api('POST', '/deals', 201, {
    title: 'Alder studio fit-out',
    stageId: prospecting.id,
    currency: 'USD',
    value: '1250.25',
    companyId: company.id,
    contactId: contact.id,
    assigneeId: reviewerId,
    expectedCloseDate: dayOffset(12),
  });
  await api('POST', `/deals/${deal.id}/stage`, 200, {
    stageId: proposal.id,
    version: deal.version,
  });
  const design = await api('POST', '/deals', 201, {
    title: 'Showroom lighting design',
    stageId: prospecting.id,
    currency: 'EUR',
    value: '825.50',
    companyId: company.id,
  });
  await api('POST', `/deals/${design.id}/stage`, 200, {
    stageId: won.id,
    version: design.version,
  });
  await api('POST', '/tasks', 201, {
    title: 'Confirm delivery window',
    priority: 'HIGH',
    dealId: deal.id,
    dueDate: dayOffset(3),
    assigneeId: reviewerId,
  });
  await api('POST', '/notes', 201, {
    title: 'Alder planning meeting',
    body: 'Please confirm the delivery window with Casey on Friday. Follow up next week with the upholstery samples.',
    dealId: deal.id,
    assigneeId: reviewerId,
  });
}

async function verifyExisting(db, passwords, credentials) {
  const owner = await db.user.findUnique({
    where: { email: ownerEmail },
    include: { memberships: { include: { organization: true } } },
  });
  const reviewer = await db.user.findUnique({
    where: { email: reviewerEmail },
    include: { memberships: { include: { organization: true } } },
  });
  const isolation = await db.user.findUnique({
    where: { email: isolationEmail },
    include: { memberships: { include: { organization: true } } },
  });
  const ownerMembership = owner?.memberships.find(
    ({ role, organization }) =>
      role === 'OWNER' && organization.name === organizationName,
  );
  const reviewerMembership = reviewer?.memberships[0];
  const marker =
    ownerMembership &&
    (await db.note.findFirst({
      where: {
        organizationId: ownerMembership.organizationId,
        title: completionNote,
      },
      select: { id: true },
    }));
  if (
    !marker ||
    reviewer?.memberships.length !== 1 ||
    reviewerMembership?.organizationId !== ownerMembership.organizationId ||
    reviewerMembership?.role !== 'MEMBER' ||
    isolation?.memberships.length !== 1 ||
    isolation.memberships[0].role !== 'OWNER' ||
    isolation.memberships[0].organization.name !== isolationName ||
    !(await passwords.verify(credentials.ownerPassword, owner?.passwordHash)) ||
    !(await passwords.verify(
      credentials.reviewerPassword,
      reviewer?.passwordHash,
    ))
  ) {
    throw new FixtureError(
      'The workspace has records and its completed fixture or passphrases did not match. Preserve the target and inspect it before any recovery.',
    );
  }
}

async function seed(app, database, passwords, credentials, inspectOnly) {
  return database.$transaction(
    async (db) => {
      const [lock] =
        await db.$queryRaw`SELECT pg_try_advisory_xact_lock(38808, 2) AS acquired`;
      if (!lock?.acquired) {
        throw new FixtureError(
          'Hosted fixture preparation is already in progress.',
        );
      }
      if ((await db.user.count()) > 0 || (await db.organization.count()) > 0) {
        await verifyExisting(db, passwords, credentials);
        return 'preserved';
      }
      if (inspectOnly) {
        throw new FixtureError('No completed hosted fixture was found.');
      }

      await app.listen(0, '127.0.0.1');
      const request = requestApi(await app.getUrl());
      const cookies = [];
      const remember = ({ cookie, data }) => {
        assert.ok(cookie);
        cookies.push(cookie);
        return { cookie, data };
      };
      try {
        const owner = remember(
          await request('POST', '/auth/signup', 201, {
            body: {
              email: ownerEmail,
              displayName: 'Morgan Ellis',
              organizationName,
              password: credentials.ownerPassword,
            },
          }),
        );
        const isolation = remember(
          await request('POST', '/auth/signup', 201, {
            body: {
              email: isolationEmail,
              displayName: 'Cameron Lee',
              organizationName: isolationName,
              password: randomBytes(32).toString('base64url'),
            },
          }),
        );
        const reviewerHash = await passwords.hash(credentials.reviewerPassword);
        await database.user.create({
          data: {
            email: reviewerEmail,
            displayName: 'Taylor Rivers',
            passwordHash: reviewerHash,
          },
        });
        const reviewer = remember(
          await request('POST', '/auth/login', 200, {
            body: {
              email: reviewerEmail,
              password: credentials.reviewerPassword,
            },
          }),
        );
        const primaryId = owner.data.activeOrganizationId;
        const secondaryId = isolation.data.activeOrganizationId;
        const ownerApi = organizationApi(request, owner.cookie, primaryId);
        const secondaryApi = organizationApi(
          request,
          isolation.cookie,
          secondaryId,
        );
        const invitation = await ownerApi('POST', '/invitations', 201, {
          email: reviewerEmail,
          role: 'MEMBER',
        });
        await request('POST', '/invitations/accept', 200, {
          cookie: reviewer.cookie,
          body: { token: invitation.token },
        });
        const { data: view } = await request('GET', '/auth/session', 200, {
          cookie: reviewer.cookie,
        });
        assert.equal(view.memberships.length, 1);
        const [membership] = view.memberships;
        assert.equal(membership.organizationId, primaryId);
        assert.equal(membership.role, 'MEMBER');
        await addFictionalRecords(ownerApi, membership.membershipId);
        await secondaryApi('POST', '/companies', 201, {
          name: 'Westlake Facilities',
        });

        const reviewerApi = organizationApi(
          request,
          reviewer.cookie,
          primaryId,
        );
        const overview = await reviewerApi('GET', '/reports/overview', 200);
        assert.equal(overview.companies.active, 1);
        assert.equal(overview.leads.active, 1);
        assert.deepEqual(
          overview.deals.byCurrency.map(({ currency, openValue, wonValue }) => [
            currency,
            openValue,
            wonValue,
          ]),
          [
            ['EUR', '0.00', '825.50'],
            ['USD', '1250.25', '0.00'],
          ],
        );
        await reviewerApi('GET', '/audit', 403);
        const outsideApi = organizationApi(
          request,
          reviewer.cookie,
          secondaryId,
        );
        await outsideApi('GET', '/reports/overview', 404);
        await ownerApi('POST', '/notes', 201, {
          title: completionNote,
          body: 'This workspace contains fictional records. Start with Alder & Finch Interiors, follow the studio fit-out deal and try Local rules with the Alder planning meeting notes.',
        });
      } finally {
        for (const cookie of cookies) {
          try {
            await request('POST', '/auth/logout', 204, { cookie });
          } catch {
            console.error(
              'A hosted fixture setup session could not be revoked.',
            );
          }
        }
      }
      return 'prepared';
    },
    { timeout: 120_000 },
  );
}

export async function provisionHostedWorkspace(
  credentials,
  { inspectOnly = false } = {},
) {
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
  const environment = {
    ...validateEnvironment({
      DATABASE_URL: credentials.databaseUrl,
      APP_ORIGIN: browserOrigin,
    }),
    // The operator can be in a different region while a free compute wakes.
    databaseConnectTimeoutMs: 10_000,
  };
  const app = await NestFactory.create(AppModule.configure(environment), {
    logger: false,
    abortOnError: false,
  });
  try {
    const database = app.get(DatabaseService).client;
    const [target] = await database.$queryRaw`
      SELECT current_database() AS name, current_user AS role,
             shobj_description(oid, 'pg_database') AS marker
      FROM pg_database WHERE datname = current_database()
    `;
    if (
      target?.name !== databaseName ||
      target?.marker !== databaseMarker ||
      target?.role !== runtimeRole
    ) {
      throw new FixtureError(
        'PostgreSQL did not verify the dedicated hosted fixture target.',
      );
    }
    configureApp(app, environment);
    return await seed(
      app,
      database,
      app.get(PasswordService),
      credentials,
      inspectOnly,
    );
  } finally {
    await app.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const inspectOnly = args.length === 1 && args[0] === '--verify';
  if (args.length && !inspectOnly) {
    throw new FixtureError(
      'Use --verify to check the existing hosted fixture.',
    );
  }
  const credentials = readHostedFixtureEnvironment(process.env);
  const result = await provisionHostedWorkspace(credentials, { inspectOnly });
  console.log(
    result === 'prepared'
      ? 'Prepared and verified the hosted fictional workspace.'
      : 'Verified the existing hosted fictional workspace. Existing records were preserved.',
  );
  console.log(
    `Reviewer: ${reviewerEmail}. Starting workspace: ${organizationName}.`,
  );
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  try {
    await main();
  } catch (error) {
    console.error(
      error instanceof FixtureError
        ? error.message
        : 'Hosted fixture preparation failed. Verify the build and isolated connection. Inspect the database before retrying after a partial run.',
    );
    process.exitCode = 1;
  }
}
