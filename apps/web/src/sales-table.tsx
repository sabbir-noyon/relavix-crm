import { useEffect, useRef } from 'react';
import { RecordActivityLink } from './activity-link';
import { type CustomerAssignee } from './customer-api';
import { type OrganizationScope } from './organization-scope';
import { canManageTeam } from './roles';
import { type SalesKind, type SalesRecord } from './sales-api';
import { recordRelation, relatedLabels, relatedKinds } from './sales-values';

export function canEditSalesRecord(
  scope: OrganizationScope,
  record: SalesRecord,
) {
  return (
    !record.archivedAt &&
    (canManageTeam(scope.membership.role) ||
      record.assigneeId === scope.membership.membershipId)
  );
}

function assigneeName(
  record: SalesRecord,
  assignees: CustomerAssignee[] | undefined,
) {
  if (!record.assigneeId) return 'Unassigned';
  return (
    assignees?.find(({ id }) => id === record.assigneeId)?.displayName ??
    'Assigned'
  );
}

function recordFields(record: SalesRecord, kind: SalesKind) {
  if (kind === 'deals')
    return [
      ['Stage', record.stage?.name],
      ['Value', record.value && `${record.currency} ${record.value}`],
      ['Expected close date', record.expectedCloseDate],
    ] as const;
  if (kind === 'tasks')
    return [
      ['Status', record.status === 'DONE' ? 'Done' : 'Open'],
      [
        'Priority',
        record.priority &&
          `${record.priority[0]}${record.priority.slice(1).toLowerCase()}`,
      ],
      ['Due date', record.dueDate],
    ] as const;
  return [];
}

export function SalesDetails({
  record,
  kind,
  assignees,
  close,
}: {
  record: SalesRecord;
  kind: SalesKind;
  assignees: CustomerAssignee[] | undefined;
  close: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const fields = [
    ...recordFields(record, kind),
    ['Assigned to', assigneeName(record, assignees)],
    ['Description', record.description],
    ['Author', record.author?.displayName],
    ['Note body', record.body],
    ...relatedKinds.map((kind) => {
      const target = recordRelation(record, kind);
      return [
        relatedLabels[kind],
        target && `${target.label}${target.archivedAt ? ' (archived)' : ''}`,
      ] as const;
    }),
  ] as const;
  return (
    <section className="panel customer-editor" aria-label={record.title}>
      <h2 ref={heading} tabIndex={-1}>
        {record.title}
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

export function SalesTable({
  title,
  kind,
  scope,
  rows,
  assignees,
  busy,
  view,
  edit,
  archive,
  restore,
  complete,
}: {
  title: string;
  kind: SalesKind;
  scope: OrganizationScope;
  rows: SalesRecord[];
  assignees: CustomerAssignee[] | undefined;
  busy: boolean;
  view: (record: SalesRecord) => void;
  edit: (record: SalesRecord) => void;
  archive: (record: SalesRecord) => void;
  restore: (record: SalesRecord) => void;
  complete: (record: SalesRecord) => void;
}) {
  const manager = canManageTeam(scope.membership.role);
  const columns = rows[0] ? recordFields(rows[0], kind) : [];
  return (
    <div
      className="customer-table"
      tabIndex={0}
      role="region"
      aria-label={`${title} table`}
    >
      <table aria-label={title}>
        <thead>
          <tr>
            <th scope="col">Title</th>
            {columns.map(([name]) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
            <th scope="col">Assigned to</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((record) => {
            const editable = canEditSalesRecord(scope, record);
            return (
              <tr key={record.id}>
                <th scope="row">{record.title}</th>
                {recordFields(record, kind).map(([name, value]) => (
                  <td key={name}>{value || '—'}</td>
                ))}
                <td>{assigneeName(record, assignees)}</td>
                <td>
                  <div className="customer-row-actions">
                    <button
                      type="button"
                      aria-label={`View ${record.title}`}
                      disabled={busy}
                      onClick={() => view(record)}
                    >
                      View
                    </button>
                    {editable && (
                      <button
                        type="button"
                        aria-label={`Edit ${record.title}`}
                        disabled={busy}
                        onClick={() => edit(record)}
                      >
                        Edit
                      </button>
                    )}
                    {editable &&
                      kind === 'tasks' &&
                      record.status === 'OPEN' && (
                        <button
                          type="button"
                          aria-label={`Complete ${record.title}`}
                          disabled={busy}
                          onClick={() => complete(record)}
                        >
                          Complete
                        </button>
                      )}
                    {manager &&
                      (record.archivedAt ? (
                        <button
                          type="button"
                          aria-label={`Restore ${record.title}`}
                          disabled={busy}
                          onClick={() => restore(record)}
                        >
                          Restore
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Archive ${record.title}`}
                          disabled={busy}
                          onClick={() => archive(record)}
                        >
                          Archive
                        </button>
                      ))}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
