import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { type CustomerAssignee, readCustomerAssignees } from './customer-api';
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
  readSalesRecords,
  restoreSalesRecord,
  saveSalesRecord,
} from './sales-api';
import { useSalesAction } from './sales-action';
import { SalesFilterForm } from './sales-filters';
import { SalesForm } from './sales-form';
import { SalesDetails, SalesTable } from './sales-table';

const labels = {
  deals: { title: 'Deals', singular: 'deal' },
  tasks: { title: 'Tasks', singular: 'task' },
  notes: { title: 'Notes', singular: 'note' },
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
  const confirmHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (editor?.mode === 'archive') confirmHeading.current?.focus();
  }, [editor]);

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

  return (
    <section aria-label={`${title} results`}>
      {!filters.archived && !editor && (
        <button
          type="button"
          disabled={action.busy}
          onClick={() => setMode({ mode: 'create' })}
        >
          New {singular}
        </button>
      )}
      <p role="status">{action.notice}</p>
      {action.problem && (
        <div>
          <p role="alert">{action.problem.message}</p>
          {action.problem.conflict && (
            <button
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
      )}
      {editor?.mode === 'archive' && (
        <section className="panel customer-editor">
          <h2 tabIndex={-1} ref={confirmHeading}>
            Archive {editor.record.title}?
          </h2>
          <div className="record-actions">
            <button
              type="button"
              disabled={action.busy}
              onClick={() =>
                write(
                  () => archiveSalesRecord(org, kind, editor.record),
                  'Record archived.',
                )
              }
            >
              Confirm archive
            </button>
            <button
              type="button"
              disabled={action.busy}
              onClick={() => setMode(null)}
            >
              Cancel
            </button>
          </div>
        </section>
      )}
      {editor?.mode === 'view' && (
        <SalesDetails
          key={editor.record.id}
          kind={kind}
          record={editor.record}
          assignees={assignees}
          close={() => setMode(null)}
        />
      )}
      {(editor?.mode === 'create' || editor?.mode === 'edit') && (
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
      )}
      {list.isError ? (
        <OrganizationPageError
          list={list}
          message={`Could not load ${kind}.`}
        />
      ) : !list.data ? (
        <p role="status">Loading {kind}…</p>
      ) : list.data.length === 0 ? (
        <p>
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

  return (
    <>
      <h1>{labels[kind].title}</h1>
      {kind === 'deals' && (
        <p>
          <Link to="/pipeline">View pipeline</Link>
        </p>
      )}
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
    </>
  );
}

export function DealsPage({ scope }: { scope: OrganizationScope }) {
  const pipeline = useOrganizationResource(scope, 'pipeline', readPipeline);
  if (pipeline.isError || !pipeline.data) {
    return (
      <>
        <h1>Deals</h1>
        {pipeline.isError ? (
          <RetryPanel
            message="Could not load the pipeline."
            retry={() => void pipeline.refetch()}
          />
        ) : (
          <p role="status">Loading pipeline…</p>
        )}
      </>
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
