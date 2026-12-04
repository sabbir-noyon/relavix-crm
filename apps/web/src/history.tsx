import { type FormEvent, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { activityRecordFilters, isActivityRecordId } from './activity-link';
import { PageHeader } from './design';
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
  initialFilters,
  apply,
}: {
  kind: HistoryKind;
  initialFilters: HistoryFilters;
  apply: (filters: HistoryFilters) => void;
}) {
  const [type, setType] = useState<ActivityType | undefined>(
    initialFilters.entityType,
  );
  const [recordId, setRecordId] = useState(initialFilters.entityId ?? '');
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
    if (entityId && !isActivityRecordId(entityId)) {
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
      className="insight-card insight-filters"
      aria-label="History filters"
      onSubmit={submit}
      onReset={() => {
        setType(undefined);
        setRecordId('');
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
              onChange={(event) => {
                setType(
                  selectedValue(activityTypes, event.currentTarget.value),
                );
                setRecordId('');
              }}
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
              name="entityId"
              maxLength={36}
              disabled={!type}
              value={recordId}
              onChange={(event) => setRecordId(event.currentTarget.value)}
            />
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="insight-actions">
        <button className="ui-primary" type="submit">
          Apply filters
        </button>
        <button className="ui-secondary" type="reset">
          Clear filters
        </button>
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
        <div className="ui-state" role="status">
          Loading {kind} history…
        </div>
      ) : list.data.length === 0 ? (
        <p className="ui-empty">No events match these filters.</p>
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
  initialFilters = {},
}: {
  scope: OrganizationScope;
  kind: HistoryKind;
  title: string;
  initialFilters?: HistoryFilters;
}) {
  const [filters, setFilters] = useState(initialFilters);
  return (
    <>
      <HistoryFilterForm
        kind={kind}
        initialFilters={filters}
        apply={setFilters}
      />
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
  const location = useLocation();
  const navigate = useNavigate();
  const state: unknown = location.state;
  const hasState = state !== null && typeof state === 'object';
  const hasRecord = hasState && 'activityRecord' in state;
  const viewKey =
    hasState &&
    'activityViewKey' in state &&
    typeof state.activityViewKey === 'string'
      ? state.activityViewKey
      : location.key;

  useEffect(() => {
    if (hasRecord) {
      void navigate(
        {
          pathname: location.pathname,
          search: location.search,
          hash: location.hash,
        },
        { replace: true, state: { activityViewKey: location.key } },
      );
    }
  }, [
    hasRecord,
    location.hash,
    location.key,
    location.pathname,
    location.search,
    navigate,
  ]);

  return (
    <>
      <PageHeader
        title="Activity"
        description="Review changes to records in this organization."
      />
      <HistoryView
        key={viewKey}
        scope={scope}
        kind="activity"
        title="Activity"
        initialFilters={activityRecordFilters(
          state,
          scope.membership.organizationId,
        )}
      />
    </>
  );
}

export function AuditPage({ scope }: { scope: OrganizationScope }) {
  return (
    <>
      <PageHeader
        title="Audit log"
        description="Review organization and access changes."
      />
      {canManageTeam(scope.membership.role) ? (
        <HistoryView scope={scope} kind="audit" title="Audit log" />
      ) : (
        <p className="ui-empty">
          Audit history is available to owners and admins.
        </p>
      )}
    </>
  );
}
