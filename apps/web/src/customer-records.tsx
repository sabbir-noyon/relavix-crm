import { useLayoutEffect, useRef, useState } from 'react';
import { RecordActivityLink } from './activity-link';
import { ApiError } from './api';
import {
  type CustomerFilters,
  type CustomerInput,
  type CustomerKind,
  type CustomerRecord,
  archiveCustomer,
  defaultCustomerFilters,
  readCustomerAssignees,
  readCustomers,
  restoreCustomer,
  saveCustomer,
} from './customer-api';
import { CustomerFilterForm } from './customer-filters';
import {
  CustomerDetails,
  CustomerForm,
  canEditCustomer,
} from './customer-form';
import { CustomerTable } from './customer-table';
import { Icon, PageHeader, RecordOverlay } from './design';
import {
  OrganizationPageError,
  OrganizationPagination,
  useOrganizationPage,
} from './organization-page';
import {
  type OrganizationScope,
  useOrganizationResource,
} from './organization-scope';
import { canManageTeam } from './roles';
import { useSession } from './session';
import './customer.css';

const labels = {
  companies: { title: 'Companies', singular: 'company' },
  contacts: { title: 'Contacts', singular: 'contact' },
  leads: { title: 'Leads', singular: 'lead' },
};

type Editor =
  | { mode: 'create' }
  | { mode: 'edit' | 'view' | 'archive' | 'restore'; record: CustomerRecord };
type Change =
  | { operation: 'save'; input: CustomerInput; id?: string }
  | { operation: 'archive' | 'restore'; id: string };

function customerFailure(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 400)
      return 'Check the details you entered and try again.';
    if (error.status === 403) return 'Your role cannot make this change.';
    if (error.status === 404)
      return 'The record or one of its selections is unavailable.';
    if (error.status === 409)
      return 'This change conflicts with the current record. Refresh and check its status.';
  }
  return 'Could not save this change. Try again.';
}

function CustomerList({
  scope,
  kind,
  filters,
  editor,
  setEditor,
  busy,
  setBusy,
}: {
  scope: OrganizationScope;
  kind: CustomerKind;
  filters: CustomerFilters;
  editor: Editor | null;
  setEditor: (editor: Editor | null) => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const { title, singular } = labels[kind];
  const { recheckSession } = useSession();
  const organizationId = scope.membership.organizationId;
  const list = useOrganizationPage(
    scope,
    kind,
    (org, after, signal) => readCustomers(org, kind, filters, after, signal),
    filters,
  );
  const assignees = useOrganizationResource(
    scope,
    'customer-assignees',
    readCustomerAssignees,
  );
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const mounted = useRef(false);
  const pending = useRef(false);
  const manager = canManageTeam(scope.membership.role);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function applyChange(input: Change) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setNotice('');
    setProblem('');
    try {
      switch (input.operation) {
        case 'save':
          await saveCustomer(organizationId, kind, input.input, input.id);
          break;
        case 'archive':
          await archiveCustomer(organizationId, kind, input.id);
          break;
        case 'restore':
          await restoreCustomer(organizationId, kind, input.id);
          break;
      }
      if (!mounted.current) return;
      await list.restart();
      if (!mounted.current) return;
      setEditor(null);
      setNotice(
        input.operation === 'save'
          ? input.id
            ? 'Changes saved.'
            : 'Record created.'
          : input.operation === 'archive'
            ? 'Record archived.'
            : 'Record restored.',
      );
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
        void recheckSession();
      }
      setProblem(customerFailure(error));
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function showEditor(value: Editor) {
    setProblem('');
    setNotice('');
    setEditor(value);
  }

  function closeEditor() {
    if (pending.current) return;
    setProblem('');
    setEditor(null);
  }

  const confirmation =
    editor?.mode === 'archive' || editor?.mode === 'restore'
      ? { operation: editor.mode, id: editor.record.id }
      : null;
  let overlayTitle = '';
  if (editor?.mode === 'view') overlayTitle = editor.record.name;
  if (editor?.mode === 'create') overlayTitle = `Create ${singular}`;
  if (editor?.mode === 'edit') overlayTitle = `Edit ${singular}`;
  if (editor?.mode === 'archive')
    overlayTitle = `Archive ${editor.record.name}?`;
  if (editor?.mode === 'restore')
    overlayTitle = `Restore ${editor.record.name}?`;

  return (
    <section className="customer-results" aria-label={`${title} results`}>
      <p className="customer-notice" role="status">
        {notice}
      </p>
      {editor && (
        <RecordOverlay
          title={overlayTitle}
          variant={confirmation ? 'dialog' : 'drawer'}
          onClose={closeEditor}
          dismissible={!busy}
        >
          {editor.mode === 'view' && (
            <>
              <CustomerDetails
                record={editor.record}
                assignees={assignees.data}
              />
              <div className="customer-overlay-actions">
                <RecordActivityLink kind={kind} record={editor.record} />
                {manager && (
                  <button
                    type="button"
                    className="ui-secondary"
                    onClick={() =>
                      showEditor({
                        mode: editor.record.archivedAt ? 'restore' : 'archive',
                        record: editor.record,
                      })
                    }
                  >
                    <Icon
                      name={editor.record.archivedAt ? 'restore' : 'archive'}
                    />
                    {editor.record.archivedAt ? 'Restore' : 'Archive'}{' '}
                    {singular}
                  </button>
                )}
                {canEditCustomer(scope, editor.record) && (
                  <button
                    type="button"
                    className="ui-primary"
                    onClick={() =>
                      showEditor({ mode: 'edit', record: editor.record })
                    }
                  >
                    <Icon name="edit" /> Edit {singular}
                  </button>
                )}
              </div>
            </>
          )}
          {confirmation && (
            <>
              <p className="customer-confirm-copy">
                {confirmation.operation === 'restore'
                  ? `This ${singular} will return to the active list.`
                  : kind === 'companies'
                    ? 'Existing contact and lead links will be kept.'
                    : `You can restore this ${singular} from the archived list.`}
              </p>
              {problem && (
                <p className="customer-error" role="alert">
                  {problem}
                </p>
              )}
              <div className="customer-overlay-actions">
                <button
                  type="button"
                  className="ui-secondary"
                  disabled={busy}
                  onClick={closeEditor}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="ui-primary"
                  disabled={busy}
                  onClick={() => void applyChange(confirmation)}
                >
                  {busy
                    ? 'Saving…'
                    : confirmation.operation === 'archive'
                      ? 'Confirm archive'
                      : 'Confirm restore'}
                </button>
              </div>
            </>
          )}
          {(editor.mode === 'create' || editor.mode === 'edit') && (
            <CustomerForm
              key={editor.mode === 'edit' ? editor.record.id : 'new'}
              kind={kind}
              singular={singular}
              scope={scope}
              record={editor.mode === 'edit' ? editor.record : undefined}
              assignees={assignees.isError ? undefined : assignees.data}
              assigneeError={assignees.isError}
              retryAssignees={() => void assignees.refetch()}
              busy={busy}
              problem={problem}
              save={(input) =>
                void applyChange({
                  operation: 'save',
                  input,
                  ...(editor.mode === 'edit' && { id: editor.record.id }),
                })
              }
              close={closeEditor}
            />
          )}
        </RecordOverlay>
      )}
      {list.isError ? (
        <div className="customer-result-state">
          <OrganizationPageError
            list={list}
            message={`Could not load ${kind}.`}
          />
        </div>
      ) : !list.data ? (
        <p className="ui-state customer-result-state" role="status">
          Loading {kind}…
        </p>
      ) : list.data.length === 0 ? (
        <div className="ui-empty customer-result-state">
          <h2>
            {list.pageNumber > 1
              ? `No more ${kind}.`
              : `No ${kind} match these filters.`}
          </h2>
        </div>
      ) : (
        <CustomerTable
          title={title}
          kind={kind}
          scope={scope}
          rows={list.data}
          assignees={assignees.data}
          busy={busy}
          view={(record) => showEditor({ mode: 'view', record })}
          edit={(record) => showEditor({ mode: 'edit', record })}
          archive={(record) => showEditor({ mode: 'archive', record })}
          restore={(record) => showEditor({ mode: 'restore', record })}
        />
      )}
      <footer className="customer-result-footer">
        {list.data && (
          <p aria-live="polite">
            {list.data.length} {list.data.length === 1 ? singular : kind} on
            this page
          </p>
        )}
        <OrganizationPagination
          list={list}
          label={`${title} pages`}
          disabled={busy}
        />
      </footer>
    </section>
  );
}

function CustomerRecords({
  scope,
  kind,
}: {
  scope: OrganizationScope;
  kind: CustomerKind;
}) {
  const [filters, setFilters] = useState(defaultCustomerFilters);
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const { title, singular } = labels[kind];

  return (
    <div className="customer-workspace">
      <PageHeader
        title={title}
        {...(kind === 'leads' && {
          description: 'Review, qualify, and follow up with your leads.',
        })}
        actions={
          !filters.archived && (
            <button
              type="button"
              className="ui-primary"
              disabled={busy}
              onClick={() => setEditor({ mode: 'create' })}
            >
              <Icon name="plus" size={15} /> New {singular}
            </button>
          )
        }
      />
      <section className="customer-surface" aria-label={`${title} records`}>
        <CustomerFilterForm
          scope={scope}
          kind={kind}
          filters={filters}
          disabled={busy}
          apply={setFilters}
        />
        <CustomerList
          key={JSON.stringify(filters)}
          scope={scope}
          kind={kind}
          filters={filters}
          editor={editor}
          setEditor={setEditor}
          busy={busy}
          setBusy={setBusy}
        />
      </section>
    </div>
  );
}

export function LeadsPage({ scope }: { scope: OrganizationScope }) {
  return <CustomerRecords scope={scope} kind="leads" />;
}

export function ContactsPage({ scope }: { scope: OrganizationScope }) {
  return <CustomerRecords scope={scope} kind="contacts" />;
}

export function CompaniesPage({ scope }: { scope: OrganizationScope }) {
  return <CustomerRecords scope={scope} kind="companies" />;
}
