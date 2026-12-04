import { type FormEvent, useState } from 'react';
import { type CustomerAssignee } from './customer-api';
import { Icon } from './design';
import { type OrganizationScope } from './organization-scope';
import {
  type PipelineStage,
  type SalesFilters,
  type SalesKind,
  currencies,
  stageKinds,
  taskPriorities,
  taskStatuses,
} from './sales-api';
import { SalesRelatedPicker } from './sales-related-picker';
import {
  type RelatedChoice,
  type RelatedKind,
  relatedKinds,
  relatedLabels,
  relationIds,
  selectedValue,
} from './sales-values';

export function SalesFilterForm({
  scope,
  kind,
  stages,
  assignees,
  busy,
  apply,
}: {
  scope: OrganizationScope;
  kind: SalesKind;
  stages: PipelineStage[];
  assignees: CustomerAssignee[] | undefined;
  busy: boolean;
  apply: (filters: SalesFilters) => void;
}) {
  const [target, setTarget] = useState<RelatedKind | undefined>();
  const [related, setRelated] = useState<RelatedChoice | null>(null);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const q = String(data.get('q') ?? '').trim();
    const assigneeId = String(data.get('assigneeId') ?? '');
    const criteria: SalesFilters = {
      ...(q && { q }),
      ...(assigneeId && { assigneeId }),
      ...(data.get('archived') === 'true' && { archived: true }),
    };
    if (kind === 'deals') {
      const stageId = String(data.get('stageId') ?? '');
      const status = selectedValue(stageKinds, data.get('status'));
      const currency = selectedValue(currencies, data.get('currency'));
      if (stageId) criteria.stageId = stageId;
      if (status) criteria.status = status;
      if (currency) criteria.currency = currency;
    }
    if (kind === 'tasks') {
      const status = selectedValue(taskStatuses, data.get('status'));
      const priority = selectedValue(taskPriorities, data.get('priority'));
      const dueBefore = String(data.get('dueBefore') ?? '');
      if (status) criteria.status = status;
      if (priority) criteria.priority = priority;
      if (dueBefore) criteria.dueBefore = dueBefore;
    }
    if (target && related) criteria[relationIds[target]] = related.id;
    apply(criteria);
  }

  return (
    <form
      className="sales-filters"
      aria-label="Record filters"
      onSubmit={filter}
      onReset={() => {
        setTarget(undefined);
        setRelated(null);
        apply({});
      }}
    >
      <label>
        Search records
        <input
          type="search"
          name="q"
          maxLength={160}
          placeholder={`Search ${kind}`}
        />
      </label>
      <label>
        Record state
        <select name="archived">
          <option value="">Active</option>
          <option value="true">Archived</option>
        </select>
      </label>
      <label>
        Filter by assignee
        <select name="assigneeId" disabled={!assignees}>
          <option value="">All assignments</option>
          {assignees?.map(({ id, displayName }) => (
            <option key={id} value={id}>
              {displayName}
            </option>
          ))}
        </select>
      </label>
      {kind === 'deals' && (
        <>
          <label>
            Filter by stage
            <select name="stageId">
              <option value="">All stages</option>
              {stages.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Filter by deal status
            <select name="status">
              <option value="">All statuses</option>
              {stageKinds.map((status) => (
                <option key={status} value={status}>
                  {status[0]}
                  {status.slice(1).toLowerCase()}
                </option>
              ))}
            </select>
          </label>
          <label>
            Filter by currency
            <select name="currency">
              <option value="">All currencies</option>
              {currencies.map((currency) => (
                <option key={currency}>{currency}</option>
              ))}
            </select>
          </label>
        </>
      )}
      {kind === 'tasks' && (
        <>
          <label>
            Filter by task status
            <select name="status">
              <option value="">All statuses</option>
              {taskStatuses.map((status) => (
                <option key={status} value={status}>
                  {status === 'DONE' ? 'Done' : 'Open'}
                </option>
              ))}
            </select>
          </label>
          <label>
            Filter by priority
            <select name="priority">
              <option value="">All priorities</option>
              {taskPriorities.map((priority) => (
                <option key={priority} value={priority}>
                  {priority[0]}
                  {priority.slice(1).toLowerCase()}
                </option>
              ))}
            </select>
          </label>
          <label>
            Due before
            <input type="date" name="dueBefore" />
          </label>
        </>
      )}
      {kind === 'notes' && (
        <>
          <label>
            Filter by related type
            <select
              value={target ?? ''}
              onChange={(event) => {
                setTarget(
                  selectedValue(relatedKinds, event.currentTarget.value),
                );
                setRelated(null);
              }}
            >
              <option value="">All related types</option>
              {relatedKinds.map((kind) => (
                <option key={kind} value={kind}>
                  {relatedLabels[kind]}
                </option>
              ))}
            </select>
          </label>
          {target && (
            <SalesRelatedPicker
              key={target}
              scope={scope}
              kind={target}
              selected={related}
              choose={setRelated}
              disabled={busy}
            />
          )}
        </>
      )}
      <div className="sales-actions">
        <button className="ui-primary" type="submit" disabled={busy}>
          <Icon name="search" />
          Apply filters
        </button>
        <button className="ui-secondary" type="reset" disabled={busy}>
          Clear filters
        </button>
      </div>
    </form>
  );
}
