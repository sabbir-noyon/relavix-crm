import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import { RecordActivityLink, activityRecordFilters } from './activity-link';

const entityId = 'e2372443-48d3-4b1f-874a-cc418614cd4f';

test('applies activity navigation state only for a valid record in the active organization', () => {
  const activityRecord = {
    organizationId: 'org',
    entityType: 'LEAD',
    entityId,
  };
  expect(activityRecordFilters({ activityRecord }, 'org')).toEqual({
    entityType: 'LEAD',
    entityId,
  });
  expect(activityRecordFilters({ activityRecord }, 'other')).toEqual({});
  expect(
    activityRecordFilters(
      { activityRecord: { ...activityRecord, entityType: 'OTHER' } },
      'org',
    ),
  ).toEqual({});
  expect(
    activityRecordFilters(
      { activityRecord: { ...activityRecord, entityId: 'invalid' } },
      'org',
    ),
  ).toEqual({});
  expect(activityRecordFilters({ activityViewKey: 'consumed' }, 'org')).toEqual(
    {},
  );
});

test('keeps the record and organization identifiers out of the activity link URL', () => {
  const markup = renderToStaticMarkup(
    <MemoryRouter>
      <RecordActivityLink
        kind="notes"
        record={{ id: entityId, organizationId: 'org-identifier' }}
      />
    </MemoryRouter>,
  );
  expect(markup).toContain('href="/activity"');
  expect(markup).toContain('View activity');
  expect(markup).not.toContain(entityId);
  expect(markup).not.toContain('org-identifier');
});
