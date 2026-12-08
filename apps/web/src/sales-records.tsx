import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { type CustomerAssignee, readCustomerAssignees } from './customer-api';
import { Icon, PageHeader, RecordOverlay } from './design';
import {
  OrganizationPageError,
  OrganizationPagination,
  useOrganizationPage,
} from './organization-page';
import {
  type OrganizationScope,
  RetryPanel,
  useOrganizationResource,
} from './organization-scope';
import {
  type PipelineStage,
  type SalesFilters,
  type SalesInput,
  type SalesKind,
  type SalesRecord,
  archiveSalesRecord,
  readPipeline,
  readSalesRecord,
  readSalesRecords,
  restoreSalesRecord,
  saveSalesRecord,
} from './sales-api';
import { useSalesAction } from './sales-action';
import { SalesFilterForm } from './sales-filters';
import { SalesForm } from './sales-form';
import { SalesDetails, SalesTable } from './sales-table';
import './sales.css';

const labels = {
  deals: {
    title: 'Deals',
    singular: 'deal',
    description:
      'Track opportunities, expected close dates, and customer relationships.',
  },
  tasks: {
    title: 'Tasks',
    singular: 'task',
    description: 'Prioritize and follow up on work across your organization.',
  },
  notes: {
    title: 'Notes',
    singular: 'note',
    description:
      'Keep customer conversations and work context with the related records.',
  },
};

type Editor =
  | { mode: 'create' }
  | { mode: 'edit' | 'view' | 'archive'; record: SalesRecord };

function SalesResults({
  scope,
  kind,
  filters,
  stages,
  assignees,
  assigneeError,
  retryAssignees,
  action,
}: {
  scope: OrganizationScope;
  kind: SalesKind;
  filters: SalesFilters;
  stages: PipelineStage[];
  assignees: CustomerAssignee[] | undefined;
  assigneeError: boolean;
  retryAssignees: () => void;
  action: ReturnType<typeof useSalesAction>;
}) {
  const { title, singular } = labels[kind];
  const org = scope.membership.organizationId;
  const list = useOrganizationPage(
    scope,
    kind,
    (org, after, signal) => readSalesRecords(org, kind, filters, after, signal),
    filters,
  );
  const [editor, setEditor] = useState<Editor | null>(null);

  function setMode(next: Editor | null) {
    action.reset();
    setEditor(next);
  }

  function write(operation: () => Promise<unknown>, notice: string) {
    void action.run(operation, notice, () => {
      setEditor(null);
      return list.restart();
    });
  }

  function save(input: SalesInput) {
    const record = editor?.mode === 'edit' ? editor.record : undefined;
    write(
      () => saveSalesRecord(org, kind, input, record),
      record ? 'Changes saved.' : 'Record created.',
    );
  }

  const feedback = action.problem && (
    <div className="sales-feedback">
      <p role="alert">{action.problem.message}</p>
      {action.problem.conflict && (
        <button
          className="ui-secondary"
          type="button"
          onClick={() => {
            setMode(null);
            void list.restart();
          }}
        >
          Refresh records
        </button>
      )}
    </div>
  );

  return (
    <section className="sales-results" aria-label={`${title} results`}>
      <div className="sales-results-header">
        <div>
          <h2>{filters.archived ? `Archived ${kind}` : `Active ${kind}`}</h2>
          {list.data && !list.isError && (
            <span className="ui-badge">{list.data.length} shown</span>
          )}
        </div>
        {!filters.archived && (
          <button
            className="ui-primary"
            type="button"
            disabled={action.busy}
            onClick={() => setMode({ mode: 'create' })}
          >
            <Icon name="plus" /> New {singular}
          </button>
        )}
      </div>
      <p className="sales-notice" role="status">
        {action.notice}
      </p>
      {!editor && feedback}
      {editor?.mode === 'archive' && (
        <RecordOverlay
          title={`Archive ${editor.record.title}?`}
          variant="dialog"
          dismissible={!action.busy}
          onClose={() => setMode(null)}
        >
          <p className="sales-overlay-copy">
            You can restore this {singular} from the archived view.
          </p>
          {feedback}
          <div className="sales-actions sales-editor-actions">
            <button
              className="ui-primary sales-danger"
              type="button"
              disabled={action.busy}
              onClick={() =>
                write(
                  () => archiveSalesRecord(org, kind, editor.record),
                  'Record archived.',
                )
              }
            >
              {action.busy ? 'Archiving…' : 'Confirm archive'}
            </button>
            <button
              className="ui-secondary"
              type="button"
              disabled={action.busy}
              onClick={() => setMode(null)}
            >
              Cancel
            </button>
          </div>
        </RecordOverlay>
      )}
      {editor?.mode === 'view' && (
        <RecordOverlay
          key={editor.record.id}
          title={editor.record.title}
          onClose={() => setMode(null)}
        >
          <SalesDetails
            kind={kind}
            record={editor.record}
            assignees={assignees}
            close={() => setMode(null)}
          />
        </RecordOverlay>
      )}
      {(editor?.mode === 'create' || editor?.mode === 'edit') && (
        <RecordOverlay
          title={
            editor.mode === 'edit' ? `Edit ${singular}` : `Create ${singular}`
          }
          dismissible={!action.busy}
          onClose={() => setMode(null)}
        >
          {feedback}
          <SalesForm
            key={editor.mode === 'edit' ? editor.record.id : 'new'}
            scope={scope}
            kind={kind}
            singular={singular}
            stages={stages}
            record={editor.mode === 'edit' ? editor.record : undefined}
            assignees={assignees}
            assigneeError={assigneeError}
            retryAssignees={retryAssignees}
            busy={action.busy}
            save={save}
            close={() => setMode(null)}
          />
        </RecordOverlay>
      )}
      {list.isError ? (
        <OrganizationPageError
          list={list}
          message={`Could not load ${kind}.`}
        />
      ) : !list.data ? (
        <p className="ui-state" role="status">
          Loading {kind}…
        </p>
      ) : list.data.length === 0 ? (
        <p className="ui-empty">
          {list.pageNumber > 1
            ? `No more ${kind}.`
            : `No ${kind} match these filters.`}
        </p>
      ) : (
        <SalesTable
          title={title}
          kind={kind}
          scope={scope}
          rows={list.data}
          assignees={assignees}
          busy={action.busy}
          view={(record) => setMode({ mode: 'view', record })}
          edit={(record) => setMode({ mode: 'edit', record })}
          archive={(record) => setMode({ mode: 'archive', record })}
          restore={(record) =>
            write(
              () => restoreSalesRecord(org, kind, record),
              'Record restored.',
            )
          }
          complete={(record) =>
            write(
              () =>
                saveSalesRecord(
                  org,
                  kind,
                  { title: record.title, status: 'DONE' },
                  record,
                ),
              'Task completed.',
            )
          }
        />
      )}
      <OrganizationPagination
        list={list}
        label={`${title} pages`}
        disabled={action.busy}
      />
    </section>
  );
}

function SalesRecords({
  scope,
  kind,
  stages = [],
}: {
  scope: OrganizationScope;
  kind: SalesKind;
  stages?: PipelineStage[];
}) {
  const [filters, setFilters] = useState<SalesFilters>({});
  const assignees = useOrganizationResource(
    scope,
    'customer-assignees',
    readCustomerAssignees,
  );
  const action = useSalesAction();
  const options = assignees.isError ? undefined : assignees.data;
  const [search, setSearch] = useSearchParams();
  const selected = search.get('record');

  return (
    <div className="sales-surface">
      <PageHeader
        title={labels[kind].title}
        description={labels[kind].description}
        actions={
          kind === 'deals' && (
            <Link className="ui-secondary" to="/pipeline">
              <Icon name="pipeline" /> View pipeline
            </Link>
          )
        }
      />
      <SalesFilterForm
        scope={scope}
        kind={kind}
        stages={stages}
        assignees={options}
        busy={action.busy}
        apply={(criteria) => {
          action.reset();
          setFilters(criteria);
        }}
      />
      <SalesResults
        key={JSON.stringify(filters)}
        scope={scope}
        kind={kind}
        filters={filters}
        stages={stages}
        action={action}
        assignees={options}
        assigneeError={assignees.isError}
        retryAssignees={() => void assignees.refetch()}
      />
      {selected && (
        <SalesRecordLink
          key={selected}
          id={selected}
          kind={kind}
          scope={scope}
          assignees={options}
          close={() => {
            const next = new URLSearchParams(search);
            next.delete('record');
            setSearch(next, { replace: true });
          }}
        />
      )}
    </div>
  );
}

function SalesRecordLink({
  id,
  kind,
  scope,
  assignees,
  close,
}: {
  id: string;
  kind: SalesKind;
  scope: OrganizationScope;
  assignees: CustomerAssignee[] | undefined;
  close: () => void;
}) {
  const record = useOrganizationResource(
    scope,
    `sales-record:${kind}:${id}`,
    (organizationId, signal) =>
      readSalesRecord(organizationId, kind, id, signal),
  );
  return (
    <RecordOverlay
      title={record.data?.title ?? 'Record details'}
      onClose={close}
    >
      {record.isError ? (
        <RetryPanel
          message="Could not open this record in your current organization."
          retry={() => void record.refetch()}
        />
      ) : record.data ? (
        <SalesDetails
          kind={kind}
          record={record.data}
          assignees={assignees}
          close={close}
        />
      ) : (
        <p className="ui-state" role="status">
          Opening record…
        </p>
      )}
    </RecordOverlay>
  );
}

export function DealsPage({ scope }: { scope: OrganizationScope }) {
  const pipeline = useOrganizationResource(scope, 'pipeline', readPipeline);
  if (pipeline.isError || !pipeline.data) {
    return (
      <div className="sales-surface">
        <PageHeader title="Deals" description={labels.deals.description} />
        {pipeline.isError ? (
          <RetryPanel
            message="Could not load the pipeline."
            retry={() => void pipeline.refetch()}
          />
        ) : (
          <p className="ui-state" role="status">
            Loading pipeline…
          </p>
        )}
      </div>
    );
  }
  return (
    <SalesRecords scope={scope} kind="deals" stages={pipeline.data.stages} />
  );
}

export function TasksPage({ scope }: { scope: OrganizationScope }) {
  return <SalesRecords scope={scope} kind="tasks" />;
}

export function NotesPage({ scope }: { scope: OrganizationScope }) {
  return <SalesRecords scope={scope} kind="notes" />;
}
