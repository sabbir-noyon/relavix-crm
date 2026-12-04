import { RecordActivityLink } from './activity-link';
import { type CustomerAssignee } from './customer-api';
import { Icon } from './design';
import { formatMoneyAmount } from './money';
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

export function assigneeName(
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
      [
        'Value',
        record.value &&
          record.currency &&
          `${record.currency} ${formatMoneyAmount(record.value)}`,
      ],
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
  return [['Author', record.author?.displayName]] as const;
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
  const fields = [
    ...recordFields(record, kind),
    ['Assigned to', assigneeName(record, assignees)],
    ['Description', record.description],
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
    <div className="sales-detail">
      <dl className="sales-details-grid">
        {fields.map(
          ([label, value]) =>
            value && (
              <div
                key={label}
                className={
                  label === 'Note body' || label === 'Description'
                    ? 'sales-detail-long'
                    : undefined
                }
              >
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
      <div className="sales-actions sales-detail-actions">
        <RecordActivityLink kind={kind} record={record} />
        <button className="ui-secondary" type="button" onClick={close}>
          Close details
        </button>
      </div>
    </div>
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
      className="sales-table-region"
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
                <th scope="row">
                  {record.title}
                  {record.company?.name && kind === 'deals' && (
                    <span>{record.company.name}</span>
                  )}
                </th>
                {recordFields(record, kind).map(([name, value]) => (
                  <td
                    key={name}
                    className={
                      name === 'Value' ? 'sales-money-cell' : undefined
                    }
                  >
                    {value &&
                    (name === 'Stage' ||
                      name === 'Status' ||
                      name === 'Priority') ? (
                      <span
                        className="ui-badge sales-record-badge"
                        data-tone={
                          name === 'Priority' ? record.priority : record.status
                        }
                      >
                        {value}
                      </span>
                    ) : (
                      value || '—'
                    )}
                  </td>
                ))}
                <td>{assigneeName(record, assignees)}</td>
                <td>
                  <div className="sales-table-actions">
                    <button
                      className="ui-secondary"
                      type="button"
                      aria-label={`View ${record.title}`}
                      disabled={busy}
                      onClick={() => view(record)}
                    >
                      View <Icon name="chevron-right" size={13} />
                    </button>
                    {editable && (
                      <button
                        className="ui-secondary"
                        type="button"
                        aria-label={`Edit ${record.title}`}
                        disabled={busy}
                        onClick={() => edit(record)}
                      >
                        <Icon name="edit" size={13} /> Edit
                      </button>
                    )}
                    {editable &&
                      kind === 'tasks' &&
                      record.status === 'OPEN' && (
                        <button
                          className="ui-secondary"
                          type="button"
                          aria-label={`Complete ${record.title}`}
                          disabled={busy}
                          onClick={() => complete(record)}
                        >
                          <Icon name="check" size={13} /> Complete
                        </button>
                      )}
                    {manager &&
                      (record.archivedAt ? (
                        <button
                          className="ui-secondary"
                          type="button"
                          aria-label={`Restore ${record.title}`}
                          disabled={busy}
                          onClick={() => restore(record)}
                        >
                          <Icon name="restore" size={13} /> Restore
                        </button>
                      ) : (
                        <button
                          className="ui-secondary"
                          type="button"
                          aria-label={`Archive ${record.title}`}
                          disabled={busy}
                          onClick={() => archive(record)}
                        >
                          <Icon name="archive" size={13} /> Archive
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
