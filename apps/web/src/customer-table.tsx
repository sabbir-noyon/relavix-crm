import {
  type CustomerAssignee,
  type CustomerKind,
  type CustomerRecord,
  leadStatusLabels,
} from './customer-api';
import { customerAssigneeLabel, customerCompany } from './customer-form';
import { type OrganizationScope } from './organization-scope';
import { canManageTeam } from './roles';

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
      className="customer-table"
      tabIndex={0}
      role="region"
      aria-label={`${title} table`}
    >
      <table aria-label={title}>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">{kind === 'companies' ? 'Website' : 'Email'}</th>
            <th scope="col">Phone</th>
            {kind !== 'companies' && <th scope="col">Company</th>}
            {kind === 'leads' && <th scope="col">Status</th>}
            <th scope="col">Assigned to</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((record) => {
            const company = customerCompany(record);
            const canEdit =
              !record.archivedAt &&
              (manager ||
                (record.assigneeId !== null &&
                  record.assigneeId === scope.membership.membershipId));
            return (
              <tr key={record.id}>
                <th scope="row">{record.name}</th>
                <td>
                  {(kind === 'companies' ? record.website : record.email) ||
                    '—'}
                </td>
                <td>{record.phone || '—'}</td>
                {kind !== 'companies' && (
                  <td>
                    {company
                      ? `${company.name}${company.archivedAt ? ' (archived)' : ''}`
                      : '—'}
                  </td>
                )}
                {kind === 'leads' && (
                  <td>
                    {record.status ? leadStatusLabels[record.status] : '—'}
                  </td>
                )}
                <td>{customerAssigneeLabel(record, assignees)}</td>
                <td>
                  <div className="customer-row-actions">
                    <button
                      type="button"
                      aria-label={`View ${record.name}`}
                      disabled={busy}
                      onClick={() => view(record)}
                    >
                      View
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        aria-label={`Edit ${record.name}`}
                        disabled={busy}
                        onClick={() => edit(record)}
                      >
                        Edit
                      </button>
                    )}
                    {manager &&
                      (record.archivedAt ? (
                        <button
                          type="button"
                          aria-label={`Restore ${record.name}`}
                          disabled={busy}
                          onClick={() => restore(record)}
                        >
                          Restore
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Archive ${record.name}`}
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
