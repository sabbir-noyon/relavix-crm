import {
  type CustomerAssignee,
  type CustomerKind,
  type CustomerRecord,
} from './customer-api';
import {
  CustomerStatus,
  canEditCustomer,
  customerAssigneeLabel,
  customerCompany,
} from './customer-form';
import { Icon } from './design';
import { type OrganizationScope } from './organization-scope';
import { canManageTeam } from './roles';

const date = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
});

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toUpperCase();
}

export function CustomerTable({
  kind,
  title,
  scope,
  rows,
  assignees,
  busy,
  view,
  edit,
  archive,
  restore,
}: {
  kind: CustomerKind;
  title: string;
  scope: OrganizationScope;
  rows: CustomerRecord[];
  assignees: CustomerAssignee[] | undefined;
  busy: boolean;
  view: (record: CustomerRecord) => void;
  edit: (record: CustomerRecord) => void;
  archive: (record: CustomerRecord) => void;
  restore: (record: CustomerRecord) => void;
}) {
  const manager = canManageTeam(scope.membership.role);

  return (
    <div
      className="customer-record-table"
      tabIndex={0}
      role="region"
      aria-label={`${title} table`}
    >
      <table aria-label={title}>
        <thead>
          <tr>
            <th scope="col">
              {kind === 'companies'
                ? 'Company'
                : kind === 'contacts'
                  ? 'Contact'
                  : 'Lead'}
            </th>
            {kind === 'companies' && (
              <th scope="col" className="customer-table-secondary">
                Phone
              </th>
            )}
            {kind !== 'companies' && (
              <th scope="col" className="customer-table-secondary">
                Company
              </th>
            )}
            {kind === 'leads' && <th scope="col">Status</th>}
            <th scope="col" className="customer-table-secondary">
              Assigned to
            </th>
            <th scope="col" className="customer-table-secondary">
              Updated
            </th>
            <th scope="col" className="customer-table-actions">
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((record, index) => {
            const company = customerCompany(record);
            const secondary =
              (kind === 'companies' ? record.website : record.email) ||
              record.phone;
            return (
              <tr key={record.id}>
                <th scope="row">
                  <button
                    type="button"
                    className="customer-record-name"
                    aria-label={`Open ${record.name} details`}
                    disabled={busy}
                    onClick={() => view(record)}
                  >
                    <span
                      className="customer-avatar"
                      data-tone={index % 4}
                      aria-hidden="true"
                    >
                      {initials(record.name)}
                    </span>
                    <span>
                      <strong>{record.name}</strong>
                      {secondary && <small>{secondary}</small>}
                    </span>
                  </button>
                </th>
                {kind === 'companies' && (
                  <td className="customer-table-secondary">
                    {record.phone || '—'}
                  </td>
                )}
                {kind !== 'companies' && (
                  <td className="customer-table-secondary">
                    {company
                      ? `${company.name}${company.archivedAt ? ' (archived)' : ''}`
                      : '—'}
                  </td>
                )}
                {kind === 'leads' && (
                  <td>
                    {record.status ? (
                      <CustomerStatus status={record.status} />
                    ) : (
                      '—'
                    )}
                  </td>
                )}
                <td className="customer-table-secondary">
                  {customerAssigneeLabel(record, assignees)}
                </td>
                <td className="customer-table-secondary">
                  <time dateTime={record.updatedAt}>
                    {date.format(Date.parse(record.updatedAt))}
                  </time>
                </td>
                <td className="customer-table-actions">
                  <div className="customer-action-group">
                    <button
                      type="button"
                      className="ui-secondary"
                      aria-label={`View ${record.name}`}
                      disabled={busy}
                      onClick={() => view(record)}
                    >
                      View <Icon name="chevron-right" size={13} />
                    </button>
                    {canEditCustomer(scope, record) && (
                      <button
                        type="button"
                        className="ui-secondary customer-action-icon"
                        aria-label={`Edit ${record.name}`}
                        title="Edit"
                        disabled={busy}
                        onClick={() => edit(record)}
                      >
                        <Icon name="edit" size={15} />
                      </button>
                    )}
                    {manager &&
                      (record.archivedAt ? (
                        <button
                          type="button"
                          className="ui-secondary customer-action-icon"
                          aria-label={`Restore ${record.name}`}
                          title="Restore"
                          disabled={busy}
                          onClick={() => restore(record)}
                        >
                          <Icon name="restore" size={15} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="ui-secondary customer-action-icon"
                          aria-label={`Archive ${record.name}`}
                          title="Archive"
                          disabled={busy}
                          onClick={() => archive(record)}
                        >
                          <Icon name="archive" size={15} />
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
