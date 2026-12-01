import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { type AuditEntry } from './history-api';
import { HistoryTable } from './history-table';
import { AuditPage } from './history';

test('audit view displays only selected actor and structured change fields', () => {
  const record: AuditEntry & { privateDetail: string } = {
    id: 'event',
    entityId: 'record',
    entityType: 'MEMBERSHIP',
    action: 'MEMBERSHIP_REMOVED',
    createdAt: '2026-12-01T00:00:00Z',
    actor: { id: 'author', displayName: '<em>Jordan</em>' },
    previousRole: 'MEMBER',
    newRole: null,
    clearedAssignments: 0,
    privateDetail: 'sensitive fixture',
  };
  const html = renderToStaticMarkup(
    <HistoryTable title="Audit log" entries={[record]} />,
  );
  expect(html).toContain('Membership removed');
  expect(html).toContain('&lt;em&gt;Jordan&lt;/em&gt;');
  expect(html).toContain('<dt>Assignments cleared</dt><dd>0</dd>');
  expect(html).not.toContain('sensitive fixture');
});

test('a member opening the audit route gets the role notice without audit controls', () => {
  const html = renderToStaticMarkup(
    <AuditPage
      scope={{
        userId: 'user',
        membership: {
          membershipId: 'member',
          organizationId: 'org',
          organizationName: 'Example',
          role: 'MEMBER',
        },
      }}
    />,
  );

  expect(html).toContain('Audit history is available to owners and admins.');
  expect(html).not.toContain('History filters');
});
