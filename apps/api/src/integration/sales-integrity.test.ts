import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startIntegrationApp, testDatabaseUrl } from './fixtures.js';

test(
  'enforces tenant-qualified database references for sales and work records',
  { skip: !testDatabaseUrl, timeout: 90_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const alpha = await signup('Constraint Alpha');
    const beta = await signup('Constraint Beta');
    const actor = { cookie: alpha.cookie };
    const other = { cookie: beta.cookie };
    const root = `/organizations/${alpha.organizationId}`;
    const foreignRoot = `/organizations/${beta.organizationId}`;
    const { data: stages } = await request<{ stages: { id: string }[] }>(
      'GET',
      `${foreignRoot}/pipeline`,
      200,
      other,
    );
    const foreignStage = stages.stages[0]?.id;
    assert.ok(foreignStage);
    const { data: ownStages } = await request<{ stages: { id: string }[] }>(
      'GET',
      `${root}/pipeline`,
      200,
      actor,
    );
    const ownStage = ownStages.stages[0]?.id;
    assert.ok(ownStage);
    const foreignMember = await client.membership.findFirstOrThrow({
      where: { organizationId: beta.organizationId },
    });
    const { data: foreignContact } = await request<{ id: string }>(
      'POST',
      `${foreignRoot}/contacts`,
      201,
      {
        ...other,
        body: { name: 'Synthetic foreign relationship' },
      },
    );
    const constraint = (error: unknown) =>
      Boolean(
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'P2003',
      );
    await assert.rejects(
      client.deal.create({
        data: {
          organizationId: alpha.organizationId,
          title: 'Foreign stage denied',
          value: '1.00',
          currency: 'USD',
          stageId: foreignStage,
        },
      }),
      constraint,
    );
    await assert.rejects(
      client.deal.create({
        data: {
          organizationId: alpha.organizationId,
          title: 'Foreign assignee denied',
          value: '1.00',
          currency: 'USD',
          stageId: ownStage,
          assigneeId: foreignMember.id,
        },
      }),
      constraint,
    );
    await assert.rejects(
      client.task.create({
        data: {
          organizationId: alpha.organizationId,
          title: 'Foreign contact denied',
          contactId: foreignContact.id,
        },
      }),
      constraint,
    );
    await assert.rejects(
      client.note.create({
        data: {
          organizationId: alpha.organizationId,
          title: 'Foreign contact denied',
          body: 'Synthetic text',
          authorId: alpha.userId,
          contactId: foreignContact.id,
        },
      }),
      constraint,
    );
    assert.equal(
      await client.deal.count({
        where: { organizationId: alpha.organizationId },
      }),
      0,
    );
    assert.equal(
      await client.task.count({
        where: { organizationId: alpha.organizationId },
      }),
      0,
    );
    assert.equal(
      await client.note.count({
        where: { organizationId: alpha.organizationId },
      }),
      0,
    );
    assert.equal(
      await client.salesActivity.count({
        where: { organizationId: alpha.organizationId },
      }),
      0,
    );
    await assert.rejects(
      client.$transaction(async (transaction) => {
        const row = await transaction.deal.create({
          data: {
            organizationId: alpha.organizationId,
            title: 'Rollback verification',
            stageId: ownStage,
            value: '1.00',
            currency: 'USD',
          },
        });
        await transaction.salesActivity.create({
          data: {
            organizationId: alpha.organizationId,
            actorId: alpha.userId,
            entityType: 'DEAL',
            entityId: row.id,
            action: 'CREATED',
          },
        });
        throw new Error('Synthetic transaction rollback');
      }),
      /Synthetic transaction rollback/,
    );
    assert.equal(
      await client.deal.count({
        where: { organizationId: alpha.organizationId },
      }),
      0,
    );
    assert.equal(
      await client.salesActivity.count({
        where: { organizationId: alpha.organizationId },
      }),
      0,
    );
  },
);
