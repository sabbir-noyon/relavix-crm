import { type FormEvent, useEffect, useRef, useState } from 'react';
import { RecordActivityLink } from './activity-link';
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

export function CustomerForm({
  kind,
  singular,
  scope,
  record,
  assignees,
  assigneeError,
  retryAssignees,
  busy,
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
  save: (input: CustomerInput) => void;
  close: () => void;
}) {
  const [company, setCompany] = useState(() => customerCompany(record));
  const [validation, setValidation] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const title = record ? `Edit ${singular}` : `Create ${singular}`;
  const canAssign = canManageTeam(scope.membership.role);
  const existingAssignee = record?.assigneeId;
  const hasExistingAssignee = assignees?.some(
    ({ id }) => id === existingAssignee,
  );

  useEffect(() => {
    heading.current?.focus();
  }, []);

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
    <section className="panel customer-editor" aria-label={title}>
      <h2 ref={heading} tabIndex={-1}>
        {title}
      </h2>
      <form className="form-grid" autoComplete="off" onSubmit={submit}>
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
            <label>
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
              <div>
                <p role="alert">Could not load assignees.</p>
                <button type="button" onClick={retryAssignees}>
                  Retry assignees
                </button>
              </div>
            )}
          </>
        )}
        {validation && <p role="alert">{validation}</p>}
        <div className="record-actions">
          <button type="submit" disabled={busy}>
            {busy ? 'Saving…' : record ? 'Save changes' : `Create ${singular}`}
          </button>
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}

export function CustomerDetails({
  record,
  kind,
  assignees,
  close,
}: {
  record: CustomerRecord;
  kind: CustomerKind;
  assignees: CustomerAssignee[] | undefined;
  close: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const company = customerCompany(record);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  const fields = [
    ['Assigned to', customerAssigneeLabel(record, assignees)],
    ['Email address', record.email],
    ['Phone', record.phone],
    ['Website', record.website],
    [
      'Company',
      company && `${company.name}${company.archivedAt ? ' (archived)' : ''}`,
    ],
    ['Lead status', record.status && leadStatusLabels[record.status]],
    ['Source', record.source],
    ['Notes', record.notes],
  ] as const;

  return (
    <section className="panel customer-editor">
      <h2 ref={heading} tabIndex={-1}>
        {record.name}
      </h2>
      <dl className="customer-details">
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
      <div className="record-actions">
        <RecordActivityLink kind={kind} record={record} />
        <button type="button" onClick={close}>
          Close details
        </button>
      </div>
    </section>
  );
}
