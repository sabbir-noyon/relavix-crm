import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import { SalesDetails } from './sales-table';

test('renders multiline note content as text and displays the author separately', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <SalesDetails
        kind="notes"
        record={{
          id: 'note',
          organizationId: 'organization',
          title: 'Meeting notes',
          version: 1,
          assigneeId: null,
          archivedAt: null,
          createdAt: '',
          updatedAt: '',
          author: { id: 'author', displayName: 'Taylor' },
          body: 'First line\n<em>literal markup</em>',
        }}
        assignees={undefined}
        close={() => undefined}
      />
    </MemoryRouter>,
  );
  expect(html).toContain('Taylor');
  expect(html).toContain('First line\n&lt;em&gt;literal markup&lt;/em&gt;');
  expect(html).not.toContain('<em>');
});
