import { type FormEvent, useState } from 'react';
import { leadStatusLabels, leadStatuses } from './customer-api';
import {
  OrganizationPageError,
  OrganizationPagination,
  useOrganizationPage,
} from './organization-page';
import { type OrganizationScope } from './organization-scope';
import { readTeam } from './organizations-api';
import { type ReportFilters } from './reporting-api';
import { CreationDateFields, readCreationRange } from './reporting-range';
import { canManageTeam } from './roles';
import { stageKinds, taskStatuses } from './sales-api';
import { selectedValue } from './sales-values';

type Selection = { id: string; name: string };

function AssigneeSelect({
  scope,
  selected,
  choose,
  options = [],
}: {
  scope: OrganizationScope;
  selected: Selection | null;
  choose: (selected: Selection | null) => void;
  options?: Selection[];
}) {
  const me = { id: scope.membership.membershipId, name: 'Me' };
  const entries = [me, ...options.filter(({ id }) => id !== me.id)];
  if (selected && !entries.some(({ id }) => id === selected.id))
    entries.push(selected);
  return (
    <label>
      Filter by assignee
      <select
        value={selected?.id ?? ''}
        onChange={(event) =>
          choose(
            entries.find(({ id }) => id === event.currentTarget.value) ?? null,
          )
        }
      >
        <option value="">All assignees</option>
        {entries.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

function TeamAssignees(props: {
  scope: OrganizationScope;
  selected: Selection | null;
  choose: (selected: Selection | null) => void;
}) {
  const roster = useOrganizationPage(props.scope, 'report-assignees', readTeam);
  const options = roster.isError
    ? []
    : (roster.data?.map(({ id, displayName }) => ({ id, name: displayName })) ??
      []);
  return (
    <div className="insight-filter-assignees">
      <AssigneeSelect {...props} options={options} />
      {roster.isError ? (
        <OrganizationPageError
          list={roster}
          message="Could not load team assignees."
        />
      ) : !roster.data ? (
        <p role="status">Loading team assignees…</p>
      ) : null}
      <OrganizationPagination
        list={roster}
        label="Assignee pages"
        disabled={false}
      />
    </div>
  );
}

export function ReportFilterForm({
  scope,
  apply,
}: {
  scope: OrganizationScope;
  apply: (filters: ReportFilters) => void;
}) {
  const [assignee, setAssignee] = useState<Selection | null>(null);
  const [dateError, setDateError] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const range = readCreationRange(values);
    setDateError(!range);
    if (!range) return;
    const leadStatus = selectedValue(leadStatuses, values.get('leadStatus'));
    const dealStatus = selectedValue(stageKinds, values.get('dealStatus'));
    const taskStatus = selectedValue(taskStatuses, values.get('taskStatus'));
    apply({
      ...range,
      ...(assignee && { assigneeId: assignee.id }),
      ...(leadStatus && { leadStatus }),
      ...(dealStatus && { dealStatus }),
      ...(taskStatus && { taskStatus }),
    });
  }

  return (
    <form
      className="insight-card insight-filters"
      aria-label="Report filters"
      onSubmit={submit}
      onReset={() => {
        setAssignee(null);
        setDateError(false);
        apply({});
      }}
    >
      <CreationDateFields />
      {canManageTeam(scope.membership.role) ? (
        <TeamAssignees scope={scope} selected={assignee} choose={setAssignee} />
      ) : (
        <AssigneeSelect
          scope={scope}
          selected={assignee}
          choose={setAssignee}
        />
      )}
      <label>
        Lead status
        <select name="leadStatus">
          <option value="">All lead statuses</option>
          {leadStatuses.map((status) => (
            <option key={status} value={status}>
              {leadStatusLabels[status]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Deal status
        <select name="dealStatus">
          <option value="">All deal statuses</option>
          <option value="OPEN">Open</option>
          <option value="WON">Won</option>
          <option value="LOST">Lost</option>
        </select>
      </label>
      <label>
        Task status
        <select name="taskStatus">
          <option value="">All task statuses</option>
          <option value="OPEN">Open</option>
          <option value="DONE">Done</option>
        </select>
      </label>
      {dateError && (
        <p role="alert">Enter valid dates with the start before the end.</p>
      )}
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
