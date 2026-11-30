import { expect, test } from 'vitest';
import { type PipelineStage, type SalesRecord } from './sales-api';
import { allowedStages, readSalesForm, validMoney } from './sales-values';

const task: SalesRecord = {
  id: 'task',
  organizationId: 'organization',
  title: 'Follow up',
  version: 1,
  assigneeId: 'member',
  archivedAt: null,
  createdAt: '',
  updatedAt: '',
  contactId: 'original-contact',
};

test('retains an unchanged link and clears the old link when choosing a replacement', () => {
  const form = new FormData();
  form.set('title', 'Follow up');
  form.set('assigneeId', 'another-member');
  form.set('dueDate', '2027-01-02');
  const original = {
    id: 'original-contact',
    label: 'Contact',
    archivedAt: 'archived',
  };
  const revised = readSalesForm(
    'tasks',
    form,
    false,
    [{ kind: 'contacts', choice: original }],
    task,
  );
  expect(revised.contactId).toBeUndefined();
  expect(revised.assigneeId).toBeUndefined();
  expect(revised.dueDate).toBe('2027-01-02');

  expect(
    readSalesForm(
      'tasks',
      form,
      false,
      [
        {
          kind: 'leads',
          choice: { id: 'new-lead', label: 'Lead', archivedAt: null },
        },
      ],
      task,
    ),
  ).toMatchObject({ contactId: null, leadId: 'new-lead' });
  expect(readSalesForm('tasks', form, false, [], task)).toHaveProperty(
    'contactId',
    null,
  );
});

test('filters terminal-to-terminal transitions and checks money text without coercion', () => {
  const stages: PipelineStage[] = [
    { id: 'open', name: 'Prospecting', position: 1, kind: 'OPEN' },
    { id: 'won', name: 'Won', position: 2, kind: 'WON' },
    { id: 'lost', name: 'Lost', position: 3, kind: 'LOST' },
  ];
  expect(allowedStages(stages[1]!, stages).map(({ id }) => id)).toEqual([
    'open',
    'won',
  ]);
  expect(allowedStages(stages[0]!, stages)).toEqual(stages);
  expect(validMoney('999999999999.99', 'USD')).toBe(true);
  expect(validMoney('10.00', 'JPY')).toBe(false);
  expect(validMoney('1e2', 'USD')).toBe(false);
});
