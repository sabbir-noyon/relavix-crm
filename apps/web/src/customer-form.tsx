import { type FormEvent, useState } from 'react';
import { CompanyPicker } from './company-picker';
import {
  type CustomerAssignee,
  type CustomerCompany,
  type CustomerInput,
  type CustomerKind,
  type CustomerRecord,
  leadStatusLabels,
  leadStatuses,
} from './customer-api';
import { customerFormInput } from './customer-form-values';
import { type OrganizationScope } from './organization-scope';
import { canManageTeam } from './roles';

export function customerCompany(
  record: CustomerRecord | undefined,
): CustomerCompany | null {
  if (record?.company) return record.company;
  return record?.companyId
    ? { id: record.companyId, name: 'Linked company', archivedAt: null }
    : null;
}

export function customerAssigneeLabel(
  record: CustomerRecord,
  assignees: CustomerAssignee[] | undefined,
) {
  if (!record.assigneeId) return 'Unassigned';
  return (
    assignees?.find(({ id }) => id === record.assigneeId)?.displayName ??
    'Assigned'
  );
}

export function canEditCustomer(
  scope: OrganizationScope,
  record: CustomerRecord,
) {
  return (
    !record.archivedAt &&
    (canManageTeam(scope.membership.role) ||
      record.assigneeId === scope.membership.membershipId)
  );
}

export function CustomerForm({
  kind,
  singular,
  scope,
  record,
  assignees,
  assigneeError,
  retryAssignees,
  busy,
  problem,
  save,
  close,
}: {
  kind: CustomerKind;
  singular: string;
  scope: OrganizationScope;
  record: CustomerRecord | undefined;
  assignees: CustomerAssignee[] | undefined;
  assigneeError: boolean;
  retryAssignees: () => void;
  busy: boolean;
  problem: string;
  save: (input: CustomerInput) => void;
  close: () => void;
}) {
  const [company, setCompany] = useState(() => customerCompany(record));
  const [validation, setValidation] = useState('');
  const canAssign = canManageTeam(scope.membership.role);
  const existingAssignee = record?.assigneeId;
  const hasExistingAssignee = assignees?.some(
    ({ id }) => id === existingAssignee,
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = customerFormInput(
      kind,
      new FormData(event.currentTarget),
      company?.id ?? null,
      canAssign,
      record,
    );
    if (!input.name) {
      setValidation('Enter a name.');
      return;
    }
    setValidation('');
    save(input);
  }

  return (
    <form className="customer-editor-form" autoComplete="off" onSubmit={submit}>
      <fieldset className="customer-editor-fields" disabled={busy}>
        <label>
          Name
          <input
            name="name"
            defaultValue={record?.name ?? ''}
            maxLength={160}
            required
          />
        </label>
        {kind === 'companies' ? (
          <label>
            Website
            <input
              name="website"
              type="url"
              defaultValue={record?.website ?? ''}
              maxLength={2048}
            />
          </label>
        ) : (
          <label>
            Email address
            <input
              name="email"
              type="email"
              defaultValue={record?.email ?? ''}
              maxLength={254}
            />
          </label>
        )}
        <label>
          Phone
          <input
            name="phone"
            type="tel"
            defaultValue={record?.phone ?? ''}
            maxLength={40}
          />
        </label>
        {kind === 'leads' && (
          <>
            <label>
              Lead status
              <select name="status" defaultValue={record?.status ?? 'NEW'}>
                {leadStatuses.map((status) => (
                  <option key={status} value={status}>
                    {leadStatusLabels[status]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Source
              <input
                name="source"
                defaultValue={record?.source ?? ''}
                maxLength={100}
              />
            </label>
            <label className="customer-field-full">
              Notes
              <textarea
                name="notes"
                defaultValue={record?.notes ?? ''}
                maxLength={4000}
                rows={4}
              />
            </label>
          </>
        )}
        {kind !== 'companies' && (
          <CompanyPicker
            scope={scope}
            selection={company}
            choose={setCompany}
            emptyLabel="No company"
            disabled={busy}
          />
        )}
        {canAssign && (
          <>
            <label>
              Assigned to
              <select
                name="assigneeId"
                defaultValue={existingAssignee ?? ''}
                disabled={!assignees || busy}
              >
                <option value="">Unassigned</option>
                {existingAssignee && !hasExistingAssignee && (
                  <option value={existingAssignee}>Current assignee</option>
                )}
                {assignees?.map(({ id, displayName }) => (
                  <option key={id} value={id}>
                    {displayName}
                  </option>
                ))}
              </select>
            </label>
            {assigneeError && (
              <div className="customer-field-full">
                <p role="alert">Could not load assignees.</p>
                <button
                  type="button"
                  className="ui-secondary"
                  onClick={retryAssignees}
                >
                  Retry assignees
                </button>
              </div>
            )}
          </>
        )}
      </fieldset>
      {validation && (
        <p className="customer-error" role="alert">
          {validation}
        </p>
      )}
      {problem && (
        <p className="customer-error" role="alert">
          {problem}
        </p>
      )}
      <div className="customer-overlay-actions">
        <button
          type="button"
          className="ui-secondary"
          disabled={busy}
          onClick={close}
        >
          Cancel
        </button>
        <button type="submit" className="ui-primary" disabled={busy}>
          {busy ? 'Saving…' : record ? 'Save changes' : `Create ${singular}`}
        </button>
      </div>
    </form>
  );
}

export function CustomerDetails({
  record,
  assignees,
}: {
  record: CustomerRecord;
  assignees: CustomerAssignee[] | undefined;
}) {
  const company = customerCompany(record);

  const fields = [
    ['Assigned to', customerAssigneeLabel(record, assignees)],
    ['Email address', record.email],
    ['Phone', record.phone],
    ['Website', record.website],
    [
      'Company',
      company && `${company.name}${company.archivedAt ? ' (archived)' : ''}`,
    ],
    ['Source', record.source],
  ] as const;

  return (
    <section className="customer-detail">
      {(record.status || record.archivedAt) && (
        <div className="customer-detail-status">
          {record.status && <CustomerStatus status={record.status} />}
          {record.archivedAt && <span className="ui-badge">Archived</span>}
        </div>
      )}
      <dl className="customer-detail-fields">
        {fields.map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
        {record.archivedAt && (
          <div>
            <dt>Archived</dt>
            <dd>
              <time dateTime={record.archivedAt}>
                {new Date(record.archivedAt).toLocaleString()}
              </time>
            </dd>
          </div>
        )}
      </dl>
      {record.notes && (
        <div className="customer-note">
          <h3>Notes</h3>
          <p>{record.notes}</p>
        </div>
      )}
    </section>
  );
}

export function CustomerStatus({
  status,
}: {
  status: keyof typeof leadStatusLabels;
}) {
  return (
    <span
      className="ui-badge customer-status-pill"
      data-status={status.toLowerCase()}
    >
      {leadStatusLabels[status]}
    </span>
  );
}
