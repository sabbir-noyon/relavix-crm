import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startIntegrationApp, testDatabaseUrl } from './fixtures.js';

test(
  'preserves deal relationships and roles while denying foreign assignments',
  { skip: !testDatabaseUrl, timeout: 90_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const owner = await signup('Related Owner');
    const outsider = await signup('Related Foreign');
    const member = await signup('Related Member');
    const root = `/organizations/${owner.organizationId}`;
    const foreignRoot = `/organizations/${outsider.organizationId}`;
    const actor = { cookie: owner.cookie };
    const other = { cookie: outsider.cookie };
    const recipient = { cookie: member.cookie };
    const { data: invitation } = await request<{ token: string }>(
      'POST',
      `${root}/invitations`,
      201,
      {
        ...actor,
        body: { email: member.email, role: 'MEMBER' },
      },
    );
    await request('POST', '/invitations/accept', 200, {
      ...recipient,
      body: { token: invitation.token },
    });
    const membership = await client.membership.findUniqueOrThrow({
      where: {
        organizationId_userId: {
          organizationId: owner.organizationId,
          userId: member.userId,
        },
      },
    });
    const foreignMembership = await client.membership.findFirstOrThrow({
      where: { organizationId: outsider.organizationId },
    });
    const { data: pipeline } = await request<{
      stages: { id: string; kind: string }[];
    }>('GET', `${root}/pipeline`, 200, actor);
    const stageId = pipeline.stages.find(({ kind }) => kind === 'OPEN')?.id;
    assert.ok(stageId);
    const { data: company } = await request<{ id: string }>(
      'POST',
      `${root}/companies`,
      201,
      { ...actor, body: { name: 'Synthetic linked company' } },
    );
    const { data: contact } = await request<{ id: string }>(
      'POST',
      `${root}/contacts`,
      201,
      {
        ...actor,
        body: { name: 'Synthetic linked contact', companyId: company.id },
      },
    );
    const { data: foreignCompany } = await request<{ id: string }>(
      'POST',
      `${foreignRoot}/companies`,
      201,
      { ...other, body: { name: 'Synthetic foreign company' } },
    );
    const input = {
      title: 'Synthetic related deal',
      value: '123.45',
      currency: 'BDT',
      stageId,
    };
    await request('POST', `${root}/deals`, 404, {
      ...actor,
      body: { ...input, companyId: foreignCompany.id },
    });
    await request('POST', `${root}/deals`, 404, {
      ...actor,
      body: { ...input, assigneeId: foreignMembership.id },
    });
    const { data: own } = await request<{
      id: string;
      version: number;
      assigneeId: string;
    }>('POST', `${root}/deals`, 201, {
      ...recipient,
      body: { ...input, companyId: company.id, contactId: contact.id },
    });
    assert.equal(own.assigneeId, membership.id);
    const { data: managerial } = await request<{ id: string }>(
      'POST',
      `${root}/deals`,
      201,
      { ...actor, body: input },
    );
    await request('PATCH', `${root}/deals/${managerial.id}`, 403, {
      ...recipient,
      body: { version: 1, title: 'Denied' },
    });
    await request('POST', `${root}/deals/${managerial.id}/stage`, 403, {
      ...recipient,
      body: { version: 1, stageId },
    });
    await request(
      'DELETE',
      `${root}/deals/${own.id}?version=1`,
      403,
      recipient,
    );
    const { data: ownedEdit } = await request<{ version: number }>(
      'PATCH',
      `${root}/deals/${own.id}`,
      200,
      {
        ...recipient,
        body: { version: 1, title: 'Updated owned deal' },
      },
    );
    const { data: anotherCompany } = await request<{ id: string }>(
      'POST',
      `${root}/companies`,
      201,
      { ...actor, body: { name: 'Synthetic conflicting company' } },
    );
    await request('PATCH', `${root}/contacts/${contact.id}`, 409, {
      ...actor,
      body: { companyId: anotherCompany.id },
    });
    const contactAfter = await client.contact.findUniqueOrThrow({
      where: { id: contact.id },
    });
    assert.equal(contactAfter.companyId, company.id);
    await request('DELETE', `${root}/companies/${company.id}`, 204, actor);
    const { data: historic } = await request<{
      companyId: string;
      contactId: string;
    }>('GET', `${root}/deals/${own.id}`, 200, actor);
    assert.equal(historic.companyId, company.id);
    assert.equal(historic.contactId, contact.id);
    await request('POST', `${root}/deals`, 404, {
      ...actor,
      body: { ...input, companyId: company.id },
    });
    await request('PATCH', `${root}/deals/${own.id}`, 200, {
      ...recipient,
      body: { version: ownedEdit.version, title: 'Historical link preserved' },
    });
    await request('DELETE', `${root}/members/${membership.id}`, 204, actor);
    const preserved = await client.deal.findUniqueOrThrow({
      where: { id: own.id },
    });
    assert.equal(preserved.assigneeId, null);
    assert.ok(preserved.version > ownedEdit.version);
    await request('GET', `${root}/deals`, 404, recipient);
  },
);
