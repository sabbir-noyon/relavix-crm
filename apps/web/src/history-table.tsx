import { type ActivityEntry, type AuditEntry } from './history-api';
import { roleLabels } from './session-api';

const actions: Record<ActivityEntry['action'] | AuditEntry['action'], string> =
  {
    CREATED: 'Created',
    UPDATED: 'Updated',
    ARCHIVED: 'Archived',
    RESTORED: 'Restored',
    STAGE_CHANGED: 'Stage changed',
    ORGANIZATION_CREATED: 'Organization created',
    ORGANIZATION_RENAMED: 'Organization renamed',
    MEMBERSHIP_ROLE_CHANGED: 'Membership role changed',
    MEMBERSHIP_REMOVED: 'Membership removed',
    OWNERSHIP_TRANSFERRED: 'Ownership transferred',
    INVITATION_CREATED: 'Invitation created',
    INVITATION_REVOKED: 'Invitation revoked',
    INVITATION_ACCEPTED: 'Invitation accepted',
  };

const historyTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});

function EventDetails({ event }: { event: ActivityEntry | AuditEntry }) {
  if ('fromStage' in event) {
    if (event.fromStage && event.toStage)
      return `${event.fromStage.name} → ${event.toStage.name}`;
    if (event.fromStage) return `From ${event.fromStage.name}`;
    if (event.toStage) return `To ${event.toStage.name}`;
    return '—';
  }
  const { previousRole, newRole, clearedAssignments } = event;
  if (!previousRole && !newRole && typeof clearedAssignments !== 'number')
    return '—';
  return (
    <dl className="insight-event-details">
      {previousRole && (
        <div>
          <dt>Previous role</dt>
          <dd>{roleLabels[previousRole]}</dd>
        </div>
      )}
      {newRole && (
        <div>
          <dt>New role</dt>
          <dd>{roleLabels[newRole]}</dd>
        </div>
      )}
      {typeof clearedAssignments === 'number' && (
        <div>
          <dt>Assignments cleared</dt>
          <dd>{clearedAssignments}</dd>
        </div>
      )}
    </dl>
  );
}

export function HistoryTable({
  title,
  entries,
}: {
  title: string;
  entries: (ActivityEntry | AuditEntry)[];
}) {
  return (
    <div
      className="insight-table insight-history-table"
      tabIndex={0}
      role="region"
      aria-label={`${title} table`}
    >
      <table aria-label={title}>
        <thead>
          <tr>
            <th scope="col">Action</th>
            <th scope="col">Time (UTC)</th>
            <th scope="col">Actor</th>
            <th scope="col">Record</th>
            <th scope="col">Details</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((event) => (
            <tr key={event.id}>
              <th scope="row">{actions[event.action]}</th>
              <td>
                <time dateTime={event.createdAt}>
                  {historyTime.format(new Date(event.createdAt))}
                </time>
              </td>
              <td>{event.actor.displayName}</td>
              <td>
                {event.entityType[0]}
                {event.entityType.slice(1).toLowerCase()}
                <code>{event.entityId}</code>
              </td>
              <td>
                <EventDetails event={event} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
