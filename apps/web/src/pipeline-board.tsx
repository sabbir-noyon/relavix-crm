import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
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
  type SalesRecord,
  moveDealStage,
  readPipeline,
  readSalesRecords,
} from './sales-api';
import { canEditSalesRecord } from './sales-table';
import { allowedStages } from './sales-values';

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
      className="form-grid"
      onSubmit={(event) => {
        event.preventDefault();
        if (selected !== stage.id) move(selected);
      }}
    >
      <label>
        Next stage for {record.title}
        <select
          value={selected}
          disabled={busy}
          onChange={(event) => setSelected(event.currentTarget.value)}
        >
          {allowedStages(stage, stages).map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={busy || selected === stage.id}>
        Move stage
      </button>
    </form>
  );
}

function PipelineColumn({
  scope,
  stage,
  stages,
}: {
  scope: OrganizationScope;
  stage: PipelineStage;
  stages: PipelineStage[];
}) {
  const client = useQueryClient();
  const filters = { stageId: stage.id };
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
      () =>
        Promise.all([
          deals.restart(),
          client.invalidateQueries({
            queryKey: [...organizationKey(scope, 'deals'), { stageId }],
          }),
        ]),
    );
  }

  return (
    <section className="pipeline-stage" aria-label={stage.name}>
      <h2>{stage.name}</h2>
      <p role="status">{action.notice}</p>
      {action.problem && (
        <>
          <p role="alert">{action.problem.message}</p>
          {action.problem.conflict && (
            <button
              type="button"
              onClick={() => {
                action.reset();
                void deals.restart();
              }}
            >
              Refresh deals
            </button>
          )}
        </>
      )}
      {deals.isError ? (
        <OrganizationPageError
          list={deals}
          message={`Could not load deals in ${stage.name}.`}
        />
      ) : !deals.data ? (
        <p role="status">Loading deals…</p>
      ) : deals.data.length === 0 ? (
        <p>{deals.pageNumber === 1 ? 'No deals.' : 'No more deals.'}</p>
      ) : (
        <ul className="record-list">
          {deals.data.map((record) => (
            <li className="panel" key={record.id}>
              <h3>{record.title}</h3>
              <p>
                {record.currency} {record.value}
              </p>
              {record.expectedCloseDate && (
                <p>
                  Expected close{' '}
                  <time dateTime={record.expectedCloseDate}>
                    {record.expectedCloseDate}
                  </time>
                </p>
              )}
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
  const stages = [...(pipeline.data?.stages ?? [])].sort(
    (left, right) => left.position - right.position,
  );
  return (
    <>
      <h1>Pipeline</h1>
      <p>
        <Link to="/deals">View deals</Link>
      </p>
      {pipeline.isError ? (
        <RetryPanel
          message="Could not load the pipeline."
          retry={() => void pipeline.refetch()}
        />
      ) : !pipeline.data ? (
        <p role="status">Loading pipeline…</p>
      ) : (
        <div
          className="pipeline-board"
          role="region"
          aria-label={pipeline.data.name}
          tabIndex={0}
        >
          {stages.map((stage) => (
            <PipelineColumn
              key={stage.id}
              scope={scope}
              stage={stage}
              stages={stages}
            />
          ))}
        </div>
      )}
    </>
  );
}
