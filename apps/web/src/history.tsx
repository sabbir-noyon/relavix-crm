import { type FormEvent, useState } from 'react';
import {
  type ActivityType,
  type HistoryFilters,
  type HistoryKind,
  activityTypes,
  readHistory,
} from './history-api';
import { HistoryTable } from './history-table';
import {
  OrganizationPageError,
  OrganizationPagination,
  useOrganizationCursorPage,
} from './organization-page';
import { type OrganizationScope } from './organization-scope';
import { CreationDateFields, readCreationRange } from './reporting-range';
import { canManageTeam } from './roles';
import { selectedValue } from './sales-values';

function HistoryFilterForm({
  kind,
  apply,
}: {
  kind: HistoryKind;
  apply: (filters: HistoryFilters) => void;
}) {
  const [type, setType] = useState<ActivityType | undefined>();
  const [error, setError] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const range = readCreationRange(values);
    if (!range) {
      setError('Enter valid dates with the start before the end.');
      return;
    }
    const entityId = String(values.get('entityId') ?? '').trim();
    if (
      entityId &&
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(entityId)
    ) {
      setError('Enter a valid record ID.');
      return;
    }
    setError('');
    apply({
      ...range,
      ...(type && { entityType: type }),
      ...(type && entityId && { entityId }),
    });
  }

  return (
    <form
      className="panel form-grid customer-filters"
      aria-label="History filters"
      onSubmit={submit}
      onReset={() => {
        setType(undefined);
        setError('');
        apply({});
      }}
    >
      <CreationDateFields />
      {kind === 'activity' && (
        <>
          <label>
            Record type
            <select
              value={type ?? ''}
              onChange={(event) =>
                setType(selectedValue(activityTypes, event.currentTarget.value))
              }
            >
              <option value="">All record types</option>
              {activityTypes.map((type) => (
                <option key={type} value={type}>
                  {type[0]}
                  {type.slice(1).toLowerCase()}
                </option>
              ))}
            </select>
          </label>
          <label>
            Record ID
            <input
              key={type ?? ''}
              name="entityId"
              maxLength={36}
              disabled={!type}
            />
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="record-actions">
        <button type="submit">Apply filters</button>
        <button type="reset">Clear filters</button>
      </div>
    </form>
  );
}

function HistoryResults({
  scope,
  kind,
  title,
  filters,
}: {
  scope: OrganizationScope;
  kind: HistoryKind;
  title: string;
  filters: HistoryFilters;
}) {
  const list = useOrganizationCursorPage(
    scope,
    kind,
    (organizationId, after, signal) =>
      readHistory(organizationId, kind, filters, after, signal),
    filters,
  );
  return (
    <>
      {list.isError ? (
        <OrganizationPageError
          list={list}
          message={`Could not load ${kind} history.`}
        />
      ) : !list.data ? (
        <p role="status">Loading {kind} history…</p>
      ) : list.data.length === 0 ? (
        <p>No events match these filters.</p>
      ) : (
        <HistoryTable title={title} entries={list.data} />
      )}
      <OrganizationPagination
        list={list}
        label={`${title} pages`}
        disabled={false}
      />
    </>
  );
}

function HistoryView({
  scope,
  kind,
  title,
}: {
  scope: OrganizationScope;
  kind: HistoryKind;
  title: string;
}) {
  const [filters, setFilters] = useState<HistoryFilters>({});
  return (
    <>
      <HistoryFilterForm kind={kind} apply={setFilters} />
      <HistoryResults
        key={JSON.stringify(filters)}
        scope={scope}
        kind={kind}
        title={title}
        filters={filters}
      />
    </>
  );
}

export function ActivityPage({ scope }: { scope: OrganizationScope }) {
  return (
    <>
      <h1>Activity</h1>
      <HistoryView scope={scope} kind="activity" title="Activity" />
    </>
  );
}

export function AuditPage({ scope }: { scope: OrganizationScope }) {
  return (
    <>
      <h1>Audit log</h1>
      {canManageTeam(scope.membership.role) ? (
        <HistoryView scope={scope} kind="audit" title="Audit log" />
      ) : (
        <p>Audit history is available to owners and admins.</p>
      )}
    </>
  );
}
