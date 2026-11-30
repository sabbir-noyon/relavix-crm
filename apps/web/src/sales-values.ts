import {
  type PipelineStage,
  type RelatedIds,
  type SalesInput,
  type SalesKind,
  type SalesRecord,
  currencies,
  taskPriorities,
  taskStatuses,
} from './sales-api';

export const relatedKinds = [
  'leads',
  'contacts',
  'companies',
  'deals',
] as const;
export const dealRelatedKinds = ['companies', 'contacts'] as const;
export type RelatedKind = (typeof relatedKinds)[number];
export type RelatedChoice = {
  id: string;
  label: string;
  archivedAt: string | null;
};
export type SalesRelation = { kind: RelatedKind; choice: RelatedChoice | null };

export const relatedLabels: Record<RelatedKind, string> = {
  leads: 'Lead',
  contacts: 'Contact',
  companies: 'Company',
  deals: 'Deal',
};

export const relationIds = {
  leads: 'leadId',
  contacts: 'contactId',
  companies: 'companyId',
  deals: 'dealId',
} as const satisfies Record<RelatedKind, keyof RelatedIds>;

const relationFields = {
  leads: 'lead',
  contacts: 'contact',
  companies: 'company',
  deals: 'deal',
} as const;

export function recordRelation(
  record: SalesRecord | undefined,
  kind: RelatedKind,
): RelatedChoice | null {
  const id = record?.[relationIds[kind]];
  if (!id) return null;
  const summary = record?.[relationFields[kind]];
  return {
    id,
    label:
      summary?.name ??
      summary?.title ??
      `Linked ${relatedLabels[kind].toLowerCase()}`,
    archivedAt: summary?.archivedAt ?? null,
  };
}

export function selectedValue<T extends string>(
  choices: readonly T[],
  value: unknown,
) {
  return choices.find((choice) => choice === value);
}

export function allowedStages(stage: PipelineStage, stages: PipelineStage[]) {
  return stages.filter(
    ({ id, kind }) =>
      id === stage.id || stage.kind === 'OPEN' || kind === 'OPEN',
  );
}

export function validMoney(value: string, currency: SalesInput['currency']) {
  return currency === 'JPY'
    ? /^\d{1,12}$/u.test(value)
    : /^\d{1,12}(?:\.\d{1,2})?$/u.test(value);
}

export function readSalesForm(
  kind: SalesKind,
  data: FormData,
  manager: boolean,
  relations: SalesRelation[],
  record?: SalesRecord,
): SalesInput {
  function value(name: string) {
    return String(data.get(name) ?? '').trim();
  }

  const input: SalesInput = { title: value('title') };
  const assignee = value('assigneeId') || null;
  if (manager && data.has('assigneeId') && assignee !== record?.assigneeId)
    input.assigneeId = assignee;

  for (const target of kind === 'deals' ? dealRelatedKinds : relatedKinds) {
    const choice = relations.find(({ kind }) => kind === target)?.choice;
    const field = relationIds[target];
    const id = choice?.id ?? null;
    if (id !== (record?.[field] ?? null)) input[field] = id;
  }

  if (kind === 'deals') {
    input.currency = selectedValue(currencies, data.get('currency')) ?? 'USD';
    input.value = value('value');
    input.expectedCloseDate = value('expectedCloseDate') || null;
    if (!record) input.stageId = value('stageId');
  }
  if (kind === 'tasks') {
    input.status = selectedValue(taskStatuses, data.get('status')) ?? 'OPEN';
    input.priority =
      selectedValue(taskPriorities, data.get('priority')) ?? 'NORMAL';
    input.description = String(data.get('description') ?? '') || null;
    input.dueDate = value('dueDate') || null;
  }
  if (kind === 'notes') input.body = String(data.get('body') ?? '');
  return input;
}
