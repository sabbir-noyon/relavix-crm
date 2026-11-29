import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startIntegrationApp, testDatabaseUrl } from './fixtures.js';

type Request = Awaited<ReturnType<typeof startIntegrationApp>>['request'];
type Resource = 'companies' | 'contacts' | 'leads';
type Customer = {
  id: string;
  name: string;
  assigneeId: string | null;
  companyId?: string | null;
  archivedAt: string | null;
  status?: string;
};
type Assignee = { id: string; displayName: string };

const resources: Resource[] = ['companies', 'contacts', 'leads'];

async function createRecords(
  request: Request,
  scope: string,
  cookie: string,
  label: string,
  assigneeId?: string,
): Promise<Record<Resource, Customer>> {
  const assignee = assigneeId ? { assigneeId } : {};
  const { data: companies } = await request<Customer>(
    'POST',
    `${scope}/companies`,
    201,
    { cookie, body: { name: `Synthetic ${label} Company`, ...assignee } },
  );
  const { data: contacts } = await request<Customer>(
    'POST',
    `${scope}/contacts`,
    201,
    {
      cookie,
      body: {
        name: `Synthetic ${label} Contact`,
        companyId: companies.id,
        ...assignee,
      },
    },
  );
  const { data: leads } = await request<Customer>(
    'POST',
    `${scope}/leads`,
    201,
    {
      cookie,
      body: {
        name: `Synthetic ${label} Lead`,
        companyId: companies.id,
        ...assignee,
      },
    },
  );
  return { companies, contacts, leads };
}

test(
  'scopes customer records, related IDs and filters to the requested organization',
  { skip: !testDatabaseUrl, timeout: 60_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const alpha = await signup('Customer Alpha');
    const beta = await signup('Customer Beta');
    const alphaScope = `/organizations/${alpha.organizationId}`;
    const betaScope = `/organizations/${beta.organizationId}`;
    const alphaActor = { cookie: alpha.cookie };
    const betaActor = { cookie: beta.cookie };
    const alphaRecords = await createRecords(
      request,
      alphaScope,
      alpha.cookie,
      'Alpha',
    );
    const betaRecords = await createRecords(
      request,
      betaScope,
      beta.cookie,
      'Beta',
    );
    const { data: betaAssignees } = await request<Assignee[]>(
      'GET',
      `${betaScope}/customer-assignees`,
      200,
      betaActor,
    );
    const foreignAssigneeId = betaAssignees[0]?.id;
    assert.ok(foreignAssigneeId);
    assert.equal(alphaRecords.leads.status, 'NEW');

    for (const resource of resources) {
      const { id } = alphaRecords[resource];
      const foreignId = betaRecords[resource].id;
      const alphaList = `${alphaScope}/${resource}`;
      const betaList = `${betaScope}/${resource}`;
      const alphaItem = `${alphaList}/${id}`;
      const foreignItem = `${betaList}/${foreignId}`;
      const wrongRelatedItem = `${alphaList}/${foreignId}`;

      await request('GET', alphaList, 401);
      await request('GET', betaList, 404, alphaActor);
      await request('POST', betaList, 404, {
        ...alphaActor,
        body: { name: 'Synthetic denied creation' },
      });
      await request('GET', foreignItem, 404, alphaActor);
      await request('PATCH', foreignItem, 404, {
        ...alphaActor,
        body: { name: 'Synthetic denied foreign rename' },
      });
      await request('DELETE', foreignItem, 404, alphaActor);
      await request('GET', wrongRelatedItem, 404, alphaActor);
      await request('PATCH', wrongRelatedItem, 404, {
        ...alphaActor,
        body: { name: 'Synthetic denied rename' },
      });
      await request('DELETE', wrongRelatedItem, 404, alphaActor);
      await request('POST', `${wrongRelatedItem}/restore`, 404, alphaActor);
      await request('GET', `${alphaList}?after=${foreignId}`, 404, alphaActor);
      await request('POST', alphaList, 404, {
        ...alphaActor,
        body: {
          name: 'Synthetic invalid assignment',
          assigneeId: foreignAssigneeId,
        },
      });
      await request('PATCH', alphaItem, 404, {
        ...alphaActor,
        body: { assigneeId: foreignAssigneeId },
      });

      const { data: updated } = await request<Customer>(
        'PATCH',
        alphaItem,
        200,
        {
          ...alphaActor,
          body: { name: `Synthetic Alpha updated ${resource}` },
        },
      );
      assert.equal(updated.id, id);
      assert.equal(updated.name, `Synthetic Alpha updated ${resource}`);
      const { data: results } = await request<Customer[]>(
        'GET',
        `${alphaList}?q=${encodeURIComponent('ALPHA updated')}`,
        200,
        alphaActor,
      );
      assert.deepEqual(
        results.map((record) => record.id),
        [id],
      );
      const { data: foreignSearch } = await request<Customer[]>(
        'GET',
        `${alphaList}?q=${encodeURIComponent(betaRecords[resource].name)}`,
        200,
        alphaActor,
      );
      assert.deepEqual(foreignSearch, []);
      const { data: foreignUnchanged } = await request<Customer>(
        'GET',
        foreignItem,
        200,
        betaActor,
      );
      assert.equal(foreignUnchanged.name, betaRecords[resource].name);
      assert.equal(foreignUnchanged.archivedAt, null);
    }

    for (const resource of ['contacts', 'leads'] as const) {
      await request('POST', `${alphaScope}/${resource}`, 404, {
        ...alphaActor,
        body: {
          name: 'Synthetic denied relation',
          companyId: betaRecords.companies.id,
        },
      });
      await request(
        'PATCH',
        `${alphaScope}/${resource}/${alphaRecords[resource].id}`,
        404,
        {
          ...alphaActor,
          body: { companyId: betaRecords.companies.id },
        },
      );
    }
    await request('GET', `${betaScope}/customer-assignees`, 404, alphaActor);

    const leadPath = `${alphaScope}/leads`;
    await request('PATCH', `${leadPath}/${alphaRecords.leads.id}`, 200, {
      ...alphaActor,
      body: { status: 'QUALIFIED' },
    });
    const companyFilter = `companyId=${alphaRecords.companies.id}`;
    const { data: qualified } = await request<Customer[]>(
      'GET',
      `${leadPath}?status=QUALIFIED&${companyFilter}`,
      200,
      alphaActor,
    );
    assert.deepEqual(
      qualified.map(({ id }) => id),
      [alphaRecords.leads.id],
    );
    const { data: newLeads } = await request<Customer[]>(
      'GET',
      `${leadPath}?status=NEW&${companyFilter}`,
      200,
      alphaActor,
    );
    assert.deepEqual(newLeads, []);
    const { data: foreignCompanyMatches } = await request<Customer[]>(
      'GET',
      `${leadPath}?companyId=${betaRecords.companies.id}`,
      200,
      alphaActor,
    );
    assert.deepEqual(foreignCompanyMatches, []);
    const { data: literalWildcardMatches } = await request<Customer[]>(
      'GET',
      `${leadPath}?q=%25`,
      200,
      alphaActor,
    );
    assert.deepEqual(literalWildcardMatches, []);
    await request('GET', `${leadPath}?status=UNKNOWN`, 400, alphaActor);
    await request('GET', `${leadPath}?archived=maybe`, 400, alphaActor);

    await assert.rejects(
      () =>
        client.company.update({
          where: { id: alphaRecords.companies.id },
          data: { assigneeId: foreignAssigneeId },
        }),
      { code: 'P2003' },
    );
    await assert.rejects(
      () =>
        client.contact.update({
          where: { id: alphaRecords.contacts.id },
          data: { companyId: betaRecords.companies.id },
        }),
      { code: 'P2003' },
    );
    await assert.rejects(
      () =>
        client.lead.update({
          where: { id: alphaRecords.leads.id },
          data: { companyId: betaRecords.companies.id },
        }),
      { code: 'P2003' },
    );
  },
);

test(
  'archives and restores customer records with preserved links and activity',
  { skip: !testDatabaseUrl, timeout: 60_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const owner = await signup('Customer Lifecycle');
    const scope = `/organizations/${owner.organizationId}`;
    const actor = { cookie: owner.cookie };
    const records = await createRecords(
      request,
      scope,
      owner.cookie,
      'Lifecycle',
    );
    const companyId = records.companies.id;
    const companyPath = `${scope}/companies/${companyId}`;
    await request('PATCH', companyPath, 200, {
      ...actor,
      body: { name: 'Synthetic Lifecycle Renamed Company' },
    });
    await request('DELETE', companyPath, 204, actor);

    const contactPath = `${scope}/contacts/${records.contacts.id}`;
    const { data: linkedContact } = await request<Customer>(
      'PATCH',
      contactPath,
      200,
      { ...actor, body: { name: 'Synthetic Lifecycle Updated Contact' } },
    );
    assert.equal(linkedContact.companyId, companyId);
    const leadPath = `${scope}/leads/${records.leads.id}`;
    const { data: linkedLead } = await request<Customer>(
      'PATCH',
      leadPath,
      200,
      { ...actor, body: { status: 'CONTACTED', companyId } },
    );
    assert.equal(linkedLead.companyId, companyId);
    assert.equal(linkedLead.status, 'CONTACTED');

    for (const resource of ['contacts', 'leads'] as const) {
      await request('POST', `${scope}/${resource}`, 404, {
        ...actor,
        body: { name: 'Synthetic denied archived relation', companyId },
      });
    }
    const activityTypes = {
      companies: 'COMPANY',
      contacts: 'CONTACT',
      leads: 'LEAD',
    } as const;

    for (const resource of resources) {
      const collection = `${scope}/${resource}`;
      const id = records[resource].id;
      const path = `${collection}/${id}`;
      if (resource !== 'companies') await request('DELETE', path, 204, actor);
      await request('DELETE', path, 204, actor);
      const { data: archived } = await request<Customer>(
        'GET',
        path,
        200,
        actor,
      );
      assert.ok(
        archived.archivedAt && Number.isFinite(Date.parse(archived.archivedAt)),
      );
      const { data: activeList } = await request<Customer[]>(
        'GET',
        collection,
        200,
        actor,
      );
      const { data: archivedList } = await request<Customer[]>(
        'GET',
        `${collection}?archived=true`,
        200,
        actor,
      );
      assert.deepEqual(activeList, []);
      assert.deepEqual(
        archivedList.map((record) => record.id),
        [id],
      );
      await request('PATCH', path, 409, {
        ...actor,
        body: { name: 'Synthetic denied archived edit' },
      });

      const { data: restored } = await request<Customer>(
        'POST',
        `${path}/restore`,
        200,
        actor,
      );
      await request('POST', `${path}/restore`, 200, actor);
      assert.equal(restored.id, id);
      assert.equal(restored.archivedAt, null);
      const { data: reloaded } = await request<Customer>(
        'GET',
        path,
        200,
        actor,
      );
      assert.deepEqual(reloaded, restored);
      if (resource !== 'companies') assert.equal(reloaded.companyId, companyId);

      const activity = await client.customerActivity.findMany({
        where: {
          organizationId: owner.organizationId,
          entityType: activityTypes[resource],
          entityId: id,
        },
        select: { action: true, actorId: true },
      });
      assert.deepEqual(activity.map(({ action }) => action).sort(), [
        'ARCHIVED',
        'CREATED',
        'RESTORED',
        'UPDATED',
      ]);
      assert.ok(activity.every(({ actorId }) => actorId === owner.userId));
    }
  },
);

test(
  'lets members read, create self-owned records and edit their own active records',
  { skip: !testDatabaseUrl, timeout: 60_000 },
  async (context) => {
    const { request, signup, client } = await startIntegrationApp(context);
    const owner = await signup('Customer Owner');
    const member = await signup('Customer Member');
    const scope = `/organizations/${owner.organizationId}`;
    const ownerActor = { cookie: owner.cookie };
    const memberActor = { cookie: member.cookie };
    const { data: invitation } = await request<{ token: string }>(
      'POST',
      `${scope}/invitations`,
      201,
      { ...ownerActor, body: { email: member.email, role: 'MEMBER' } },
    );
    await request('POST', '/invitations/accept', 200, {
      ...memberActor,
      body: { token: invitation.token },
    });
    const { data: assignees } = await request<Assignee[]>(
      'GET',
      `${scope}/customer-assignees`,
      200,
      ownerActor,
    );
    const ownerId = assignees.find(
      ({ displayName }) => displayName === 'Customer Owner',
    )?.id;
    const memberId = assignees.find(
      ({ displayName }) => displayName === 'Customer Member',
    )?.id;
    assert.ok(ownerId && memberId);
    assert.deepEqual(assignees.map(({ displayName }) => displayName).sort(), [
      'Customer Member',
      'Customer Owner',
    ]);
    for (const assignee of assignees) {
      assert.deepEqual(Object.keys(assignee).sort(), ['displayName', 'id']);
    }
    const { data: memberAssignees } = await request<Assignee[]>(
      'GET',
      `${scope}/customer-assignees`,
      200,
      memberActor,
    );
    assert.deepEqual(memberAssignees, [
      { id: memberId, displayName: 'Customer Member' },
    ]);
    const managerRecords = await createRecords(
      request,
      scope,
      owner.cookie,
      'Manager-owned',
      ownerId,
    );
    const memberRecords = await createRecords(
      request,
      scope,
      member.cookie,
      'Member-owned',
    );

    for (const resource of resources) {
      const path = `${scope}/${resource}`;
      const managerPath = `${path}/${managerRecords[resource].id}`;
      const memberPath = `${path}/${memberRecords[resource].id}`;
      assert.equal(managerRecords[resource].assigneeId, ownerId);
      assert.equal(memberRecords[resource].assigneeId, memberId);

      await request('GET', managerPath, 200, memberActor);
      await request('PATCH', managerPath, 403, {
        ...memberActor,
        body: { name: 'Synthetic denied member edit' },
      });
      await request('POST', path, 403, {
        ...memberActor,
        body: {
          name: 'Synthetic denied delegated creation',
          assigneeId: ownerId,
        },
      });
      await request('PATCH', memberPath, 403, {
        ...memberActor,
        body: { assigneeId: ownerId },
      });
      await request('DELETE', memberPath, 403, memberActor);
      await request('POST', `${memberPath}/restore`, 403, memberActor);

      const { data: edited } = await request<Customer>(
        'PATCH',
        memberPath,
        200,
        {
          ...memberActor,
          body: { name: `Synthetic member edit ${resource}` },
        },
      );
      assert.equal(edited.assigneeId, memberId);
      const reassigned: Customer = (
        await request<Customer>('PATCH', managerPath, 200, {
          ...ownerActor,
          body: { assigneeId: memberId },
        })
      ).data;
      assert.equal(reassigned.assigneeId, memberId);
      await request('DELETE', memberPath, 204, ownerActor);
      await request('GET', memberPath, 200, memberActor);
      await request('PATCH', memberPath, 409, {
        ...memberActor,
        body: { name: 'Synthetic denied archived member edit' },
      });
    }

    await request('DELETE', `${scope}/members/${memberId}`, 204, ownerActor);
    assert.equal(await client.membership.count({ where: { id: memberId } }), 0);
    for (const resource of resources) {
      const path = `${scope}/${resource}`;
      await request('GET', path, 404, memberActor);
      for (const { id } of [
        memberRecords[resource],
        managerRecords[resource],
      ]) {
        const { data } = await request<Customer>(
          'GET',
          `${path}/${id}`,
          200,
          ownerActor,
        );
        assert.equal(data.assigneeId, null);
        if (id === memberRecords[resource].id) assert.ok(data.archivedAt);
      }
    }
  },
);
