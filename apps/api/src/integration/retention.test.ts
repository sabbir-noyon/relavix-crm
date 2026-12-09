import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { pruneExpiredMetadata } from '../maintenance/retention.js';
import { startIntegrationApp, testDatabaseUrl } from './fixtures.js';

test(
  'prunes only bounded expired metadata and preserves valid replay and business records',
  { skip: !testDatabaseUrl, timeout: 90_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const { organizationId, userId, cookie } = await signup('Retention owner');
    const base = `/organizations/${organizationId}`;
    const { data: task } = await request<{ id: string }>(
      'POST',
      `${base}/tasks`,
      201,
      { cookie, body: { title: 'Follow up with the workshop' } },
    );
    const { data: invitation } = await request<{ id: string }>(
      'POST',
      `${base}/invitations`,
      201,
      {
        cookie,
        body: { email: 'retention-invite@example.test', role: 'MEMBER' },
      },
    );
    const rollback = new Error('Rollback synthetic retention changes.');

    await assert.rejects(
      client.$transaction(async (db) => {
        const activeSession = await db.authSession.findFirstOrThrow({
          where: { userId },
        });
        const membership = await db.membership.findUniqueOrThrow({
          where: { organizationId_userId: { organizationId, userId } },
        });
        const closedSession = await db.authSession.create({
          data: {
            userId,
            tokenHash: randomBytes(32).toString('hex'),
            createdAt: new Date('1899-12-31T00:00:00.000Z'),
            expiresAt: new Date('1900-01-01T00:00:00.000Z'),
          },
        });
        const activeExpiry = new Date(Date.now() + 60_000);
        const sessionWithDraft = await db.authSession.create({
          data: {
            userId,
            tokenHash: randomBytes(32).toString('hex'),
            createdAt: new Date('1899-12-31T00:00:00.000Z'),
            expiresAt: new Date('1900-01-01T00:00:00.000Z'),
          },
        });
        await db.copilotDraft.create({
          data: {
            organizationId,
            membershipId: membership.id,
            sessionId: sessionWithDraft.id,
            scopeRevision: sessionWithDraft.scopeRevision,
            provider: 'rules',
            expiresAt: activeExpiry,
          },
        });
        const approvalKey = randomUUID();
        const validReceipt = await db.copilotDraft.create({
          data: {
            organizationId,
            membershipId: membership.id,
            sessionId: activeSession.id,
            scopeRevision: activeSession.scopeRevision,
            provider: 'rules',
            status: 'APPLIED',
            approvalKey,
            receipt: { tasks: [task.id] },
            expiresAt: activeExpiry,
          },
        });
        const expiredReceipt = await db.copilotDraft.create({
          data: {
            organizationId,
            membershipId: membership.id,
            sessionId: closedSession.id,
            scopeRevision: closedSession.scopeRevision,
            provider: 'rules',
            status: 'APPLIED',
            approvalKey: randomUUID(),
            receipt: { tasks: [task.id] },
            expiresAt: new Date('1900-01-01T00:00:00.000Z'),
          },
        });
        const laterExpiredDraft = await db.copilotDraft.create({
          data: {
            organizationId,
            membershipId: membership.id,
            sessionId: activeSession.id,
            scopeRevision: activeSession.scopeRevision,
            provider: 'rules',
            expiresAt: new Date('1900-01-02T00:00:00.000Z'),
          },
        });
        const usageDay = new Date('1900-01-01T00:00:00.000Z');
        await db.copilotExternalUsage.create({
          data: { day: usageDay, requests: 1 },
        });
        await db.invitation.update({
          where: { id: invitation.id },
          data: {
            createdAt: new Date('1899-12-31T00:00:00.000Z'),
            expiresAt: new Date('1900-01-01T00:00:00.000Z'),
          },
        });

        const databaseName = new URL(testDatabaseUrl!).pathname.slice(1);
        const change = { databaseName, batchSize: 1, apply: true };
        await assert.rejects(
          pruneExpiredMetadata(db, { ...change, databaseName: 'foreign' }),
          /does not match --database/,
        );
        const preview = await pruneExpiredMetadata(db, {
          ...change,
          apply: false,
        });
        assert.equal(preview.mode, 'preview');
        assert.equal(preview.drafts, 1);
        assert.equal(preview.externalUsageDays, 1);
        assert.ok(
          await db.copilotDraft.findUnique({
            where: { id: expiredReceipt.id },
          }),
        );
        assert.ok(
          await db.authSession.findUnique({ where: { id: closedSession.id } }),
        );
        const applied = await pruneExpiredMetadata(db, change);
        assert.deepEqual(applied, {
          database: databaseName,
          mode: 'applied',
          batchSize: 1,
          drafts: 1,
          sessions: 1,
          externalUsageDays: 1,
        });
        assert.equal(
          await db.copilotDraft.findUnique({
            where: { id: expiredReceipt.id },
          }),
          null,
        );
        assert.ok(
          await db.copilotDraft.findUnique({
            where: { id: laterExpiredDraft.id },
          }),
        );
        assert.equal(
          await db.authSession.findUnique({ where: { id: closedSession.id } }),
          null,
        );
        assert.ok(
          await db.authSession.findUnique({ where: { id: activeSession.id } }),
        );
        assert.ok(
          await db.authSession.findUnique({
            where: { id: sessionWithDraft.id },
          }),
        );
        assert.equal(
          await db.copilotExternalUsage.findUnique({
            where: { day: usageDay },
          }),
          null,
        );
        assert.equal(
          (await db.copilotDraft.findUnique({ where: { id: validReceipt.id } }))
            ?.approvalKey,
          approvalKey,
        );
        assert.ok(await db.task.findUnique({ where: { id: task.id } }));
        assert.ok(
          await db.invitation.findUnique({ where: { id: invitation.id } }),
        );
        assert.equal(
          await db.salesActivity.count({
            where: { organizationId, entityId: task.id },
          }),
          1,
        );
        throw rollback;
      }),
      (error) => error === rollback,
    );
  },
);
