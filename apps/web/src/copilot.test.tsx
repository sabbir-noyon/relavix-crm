import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { ApiError } from './api';
import {
  approvalMayHaveSucceeded,
  approveCopilotDraft,
  processCopilotNotes,
  type CopilotDraft,
} from './copilot-api';
import { buildApproval, CopilotReview, initialReview } from './copilot-review';

const draft: CopilotDraft = {
  draftId: 'draft',
  summary: '<em>Account check-in</em>',
  warnings: [],
  tasks: [
    {
      title: 'Send follow-up',
      description: 'Share the agreed outline.',
      dueDate: null,
      datePhrase: 'Friday',
      priority: null,
      source: 'Action: Send follow-up by Friday.',
    },
    {
      title: 'Schedule meeting',
      description: 'Confirm attendees.',
      dueDate: '2027-12-01',
      datePhrase: null,
      priority: 'HIGH',
      source: 'Action: Schedule meeting by 2027-12-01.',
    },
  ],
};

afterEach(() => vi.unstubAllGlobals());

test('review starts without selected records and submits only explicit edited selections', () => {
  const values = initialReview(draft);
  expect(buildApproval(values, true)).toEqual({ tasks: [] });
  const [first, second] = values.tasks;
  expect(first?.dueDate).toBeNull();
  expect(first?.priority).toBe('NORMAL');
  const edited = {
    ...values,
    tasks: [
      { ...first!, dismissed: true },
      {
        ...second!,
        selected: true,
        title: 'Confirm the workshop ',
        assigneeId: 'member',
      },
    ],
  };
  expect(buildApproval(edited, true)).toEqual({
    tasks: [
      {
        index: 1,
        title: 'Confirm the workshop',
        description: 'Confirm attendees.',
        dueDate: '2027-12-01',
        priority: 'HIGH',
        assigneeId: 'member',
      },
    ],
  });
  expect(buildApproval(edited, false).tasks[0]).not.toHaveProperty(
    'assigneeId',
  );
});

test('review renders notes as text and describes fixed member assignment', () => {
  const review = initialReview(draft);
  review.tasks[0]!.selected = true;
  const html = renderToStaticMarkup(
    <CopilotReview
      draft={draft}
      review={review}
      update={vi.fn()}
      manager={false}
      destination="Fictional organization"
      originalNote={'Line one\n<script>Example text</script>'}
      busy={false}
      frozen={false}
      confirm={vi.fn()}
      dismiss={vi.fn()}
      resume={vi.fn()}
    />,
  );
  expect(html).toContain('&lt;em&gt;Account check-in&lt;/em&gt;');
  expect(html).not.toContain('<em>Account check-in</em>');
  expect(html).toContain('Assigned to you');
  expect(html).not.toContain('Unassigned');
  expect(html).toContain('Choose a due date if confirmed');
  expect(html).toContain('<summary>Original meeting notes</summary>');
  expect(html).toContain('Line one\n&lt;script&gt;Example text&lt;/script&gt;');
  expect(html).not.toContain('<script>Example text</script>');
});

test('processing and replay use scoped paths, a cancellable request and the same approval key', async () => {
  const fetch = vi
    .fn()
    .mockImplementation(() => Promise.resolve(Response.json({})));
  vi.stubGlobal('fetch', fetch);
  const { signal } = new AbortController();
  await processCopilotNotes('org', { note: 'Action: Send follow-up.' }, signal);
  const input = { tasks: [], note: { body: 'Summary' }, approvalKey: 'once' };
  await approveCopilotDraft('org', 'draft', input, signal);
  await approveCopilotDraft('org', 'draft', input, signal);
  expect(fetch).toHaveBeenNthCalledWith(
    1,
    '/api/organizations/org/copilot/process',
    expect.objectContaining({ method: 'POST', signal, cache: 'no-store' }),
  );
  expect(fetch).toHaveBeenNthCalledWith(
    2,
    '/api/organizations/org/copilot/draft/approve',
    expect.objectContaining({
      method: 'POST',
      signal,
      body: JSON.stringify(input),
    }),
  );
  expect(fetch.mock.calls[1]).toEqual(fetch.mock.calls[2]);
  expect(approvalMayHaveSucceeded(new TypeError('Network error'))).toBe(true);
  expect(approvalMayHaveSucceeded(new ApiError(503))).toBe(true);
  expect(approvalMayHaveSucceeded(new ApiError(409))).toBe(false);
});
