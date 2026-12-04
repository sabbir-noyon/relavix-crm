import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { type CustomerAssignee, readCustomerAssignees } from './customer-api';
import { Icon, PageHeader } from './design';
import { formatMoneyAmount } from './money';
import {
  OrganizationPageError,
  OrganizationPagination,
  useOrganizationPage,
} from './organization-page';
import {
  type OrganizationScope,
  RetryPanel,
  organizationKey,
  useOrganizationResource,
} from './organization-scope';
import { useSalesAction } from './sales-action';
import {
  type PipelineStage,
  type SalesFilters,
  type SalesRecord,
  currencies,
  moveDealStage,
  readPipeline,
  readSalesRecords,
} from './sales-api';
import { assigneeName, canEditSalesRecord } from './sales-table';
import { allowedStages, selectedValue } from './sales-values';
import './sales.css';

function StageMoveForm({
  stage,
  stages,
  record,
  busy,
  move,
}: {
  stage: PipelineStage;
  stages: PipelineStage[];
  record: SalesRecord;
  busy: boolean;
  move: (stageId: string) => void;
}) {
  const [selected, setSelected] = useState(stage.id);
  return (
    <form
      className="sales-stage-move"
      onSubmit={(event) => {
        event.preventDefault();
        if (selected !== stage.id) move(selected);
      }}
    >
      <label>
        <span className="sales-visually-hidden">
          Next stage for {record.title}
        </span>
        <select
          value={selected}
          disabled={busy}
          onChange={(event) => setSelected(event.currentTarget.value)}
        >
          {allowedStages(stage, stages).map(({ id, name }) => (
            <option key={id} value={id}>
              {id === stage.id ? 'Move to…' : name}
            </option>
          ))}
        </select>
      </label>
      <button
        className="ui-secondary"
        type="submit"
        disabled={busy || selected === stage.id}
      >
        Move stage
      </button>
    </form>
  );
}

function PipelineColumn({
  scope,
  stage,
  stages,
  criteria,
  assignees,
}: {
  scope: OrganizationScope;
  stage: PipelineStage;
  stages: PipelineStage[];
  criteria: SalesFilters;
  assignees: CustomerAssignee[] | undefined;
}) {
  const client = useQueryClient();
  const heading = useRef<HTMLHeadingElement>(null);
  const filters = { ...criteria, stageId: stage.id };
  const deals = useOrganizationPage(
    scope,
    'deals',
    (organizationId, after, signal) =>
      readSalesRecords(organizationId, 'deals', filters, after, signal),
    filters,
  );
  const action = useSalesAction();
  function move(record: SalesRecord, stageId: string) {
    void action.run(
      () => moveDealStage(scope.membership.organizationId, record, stageId),
      'Deal moved.',
      async () => {
        await Promise.all([
          deals.restart(),
          client.invalidateQueries({
            queryKey: [
              ...organizationKey(scope, 'deals'),
              { ...criteria, stageId },
            ],
          }),
        ]);
        heading.current?.focus();
      },
    );
  }

  return (
    <section
      className="sales-lane"
      data-stage-kind={stage.kind}
      aria-label={stage.name}
    >
      <header className="sales-lane-heading">
        <h2 ref={heading} tabIndex={-1}>
          {stage.name}
        </h2>
        {deals.data && !deals.isError && (
          <span className="ui-badge">{deals.data.length} shown</span>
        )}
      </header>
      <p className="sales-notice" role="status">
        {action.notice}
      </p>
      {action.problem && (
        <div className="sales-feedback">
          <p role="alert">{action.problem.message}</p>
          {action.problem.conflict && (
            <button
              type="button"
              className="ui-secondary"
              onClick={() => {
                action.reset();
                void deals.restart();
                heading.current?.focus();
              }}
            >
              Refresh deals
            </button>
          )}
        </div>
      )}
      {deals.isError ? (
        <OrganizationPageError
          list={deals}
          message={`Could not load deals in ${stage.name}.`}
        />
      ) : !deals.data ? (
        <p className="ui-state" role="status">
          Loading deals…
        </p>
      ) : deals.data.length === 0 ? (
        <p className="sales-lane-empty">
          {deals.pageNumber === 1 ? 'No deals match.' : 'No more deals.'}
        </p>
      ) : (
        <ul
          className="sales-lane-cards"
          tabIndex={deals.data.length > 3 ? 0 : undefined}
          aria-label={`${stage.name} deals`}
        >
          {deals.data.map((record) => (
            <li className="sales-deal-card" key={record.id}>
              <h3>{record.title}</h3>
              {record.company?.name && (
                <p className="sales-deal-company">
                  {record.company.name}
                  {record.company.archivedAt ? ' (archived)' : ''}
                </p>
              )}
              {record.value && record.currency && (
                <p className="sales-amount">
                  {record.currency} {formatMoneyAmount(record.value)}
                </p>
              )}
              <dl className="sales-deal-meta">
                <div>
                  <dt>Assignee</dt>
                  <dd>{assigneeName(record, assignees)}</dd>
                </div>
                <div>
                  <dt>Close date</dt>
                  <dd>
                    {record.expectedCloseDate ? (
                      <time dateTime={record.expectedCloseDate}>
                        {record.expectedCloseDate}
                      </time>
                    ) : (
                      '—'
                    )}
                  </dd>
                </div>
              </dl>
              {canEditSalesRecord(scope, record) && (
                <StageMoveForm
                  key={record.version}
                  record={record}
                  stage={stage}
                  stages={stages}
                  busy={action.busy}
                  move={(stageId) => move(record, stageId)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <OrganizationPagination
        list={deals}
        label={`${stage.name} deal pages`}
        disabled={action.busy}
      />
    </section>
  );
}

export function PipelinePage({ scope }: { scope: OrganizationScope }) {
  const pipeline = useOrganizationResource(scope, 'pipeline', readPipeline);
  const assignees = useOrganizationResource(
    scope,
    'customer-assignees',
    readCustomerAssignees,
  );
  const [criteria, setCriteria] = useState<SalesFilters>({});
  const stages = [...(pipeline.data?.stages ?? [])].sort(
    (left, right) => left.position - right.position,
  );
  return (
    <div className="sales-surface">
      <PageHeader
        title="Pipeline"
        description="Review deals by stage and move them as they progress."
        actions={
          <Link to="/deals" className="ui-secondary">
            View deals <Icon name="chevron-right" />
          </Link>
        }
      />
      {pipeline.isError ? (
        <RetryPanel
          message="Could not load the pipeline."
          retry={() => void pipeline.refetch()}
        />
      ) : !pipeline.data ? (
        <p className="ui-state" role="status">
          Loading pipeline…
        </p>
      ) : (
        <>
          <form
            className="sales-filters sales-pipeline-filters"
            aria-label="Pipeline filters"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const q = String(form.get('q') ?? '').trim();
              const currency = selectedValue(currencies, form.get('currency'));
              setCriteria({ ...(q && { q }), ...(currency && { currency }) });
            }}
            onReset={() => setCriteria({})}
          >
            <label>
              Search deals{' '}
              <input
                name="q"
                type="search"
                maxLength={160}
                placeholder="Find a deal"
              />
            </label>
            <label>
              Currency{' '}
              <select name="currency">
                <option value="">All currencies</option>
                {currencies.map((currency) => (
                  <option key={currency}>{currency}</option>
                ))}
              </select>
            </label>
            <div className="sales-actions">
              <button type="submit" className="ui-primary">
                <Icon name="search" />
                Apply filters
              </button>
              <button type="reset" className="ui-secondary">
                Clear filters
              </button>
            </div>
          </form>
          <p className="sales-board-scroll-cue">
            Scroll sideways to see all stages <Icon name="chevron-right" />
          </p>
          <div
            className="sales-board"
            role="region"
            aria-label={pipeline.data.name}
            tabIndex={0}
          >
            {stages.map((stage) => (
              <PipelineColumn
                key={JSON.stringify([stage.id, criteria])}
                scope={scope}
                stage={stage}
                stages={stages}
                criteria={criteria}
                assignees={assignees.isError ? undefined : assignees.data}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
