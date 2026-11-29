import {
  type CustomerInput,
  type CustomerKind,
  type CustomerRecord,
  type LeadStatus,
  leadStatuses,
} from './customer-api';

export function customerStatus(value: unknown): LeadStatus | '' {
  return leadStatuses.find((status) => status === value) ?? '';
}

export function customerFormInput(
  kind: CustomerKind,
  form: FormData,
  companyId: string | null,
  canAssign: boolean,
  record?: CustomerRecord,
): CustomerInput {
  function value(name: string) {
    return String(form.get(name) ?? '').trim() || null;
  }

  const input: CustomerInput = {
    name: value('name') ?? '',
    phone: value('phone'),
  };
  const assigneeId = value('assigneeId');
  if (
    canAssign &&
    form.has('assigneeId') &&
    assigneeId !== record?.assigneeId
  ) {
    input.assigneeId = assigneeId;
  }
  if (kind === 'companies') {
    input.website = value('website');
    return input;
  }
  input.email = value('email');
  if (companyId !== (record?.companyId ?? null)) {
    input.companyId = companyId;
  }
  if (kind === 'leads') {
    input.source = value('source');
    input.notes = value('notes');
    input.status = customerStatus(form.get('status')) || 'NEW';
  }
  return input;
}
