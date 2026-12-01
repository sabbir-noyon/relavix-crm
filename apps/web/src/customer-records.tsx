import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
import { CustomerDetails, CustomerForm } from './customer-form';
import { CustomerTable } from './customer-table';
import {
  OrganizationPageError,
  OrganizationPagination,
  useOrganizationPage,
} from './organization-page';
import {
  type OrganizationScope,
  useOrganizationResource,
} from './organization-scope';
import { useSession } from './session';

const labels = {
  companies: { title: 'Companies', singular: 'company' },
  contacts: { title: 'Contacts', singular: 'contact' },
  leads: { title: 'Leads', singular: 'lead' },
};

type Editor =
  { mode: 'create' } | { mode: 'edit' | 'view'; record: CustomerRecord };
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
  busy,
  setBusy,
}: {
  scope: OrganizationScope;
  kind: CustomerKind;
  filters: CustomerFilters;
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
  const [editor, setEditor] = useState<Editor | null>(null);
  const [archive, setArchive] = useState<CustomerRecord | null>(null);
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const confirmation = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);
  const pending = useRef(false);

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
      setEditor(null);
      setArchive(null);
      setNotice(
        input.operation === 'save'
          ? input.id
            ? 'Changes saved.'
            : 'Record created.'
          : input.operation === 'archive'
            ? 'Record archived.'
            : 'Record restored.',
      );
      await list.restart();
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

  useEffect(() => {
    if (archive) confirmation.current?.focus();
  }, [archive]);

  function showEditor(value: Editor) {
    setProblem('');
    setArchive(null);
    setNotice('');
    setEditor(value);
  }

  function beginArchive(record: CustomerRecord) {
    setProblem('');
    setEditor(null);
    setNotice('');
    setArchive(record);
  }

  return (
    <section className="customer-results" aria-label={`${title} results`}>
      {!filters.archived && !editor && (
        <button
          type="button"
          disabled={busy}
          onClick={() => showEditor({ mode: 'create' })}
        >
          New {singular}
        </button>
      )}
      <p role="status">{notice}</p>
      {problem && <p role="alert">{problem}</p>}
      {archive && (
        <section className="panel customer-editor">
          <h2 tabIndex={-1} ref={confirmation}>
            Archive {archive.name}?
          </h2>
          {kind === 'companies' && (
            <p>Existing contact and lead links will be kept.</p>
          )}
          <div className="record-actions">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void applyChange({ operation: 'archive', id: archive.id })
              }
            >
              Confirm archive
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setArchive(null);
                setProblem('');
              }}
            >
              Cancel
            </button>
          </div>
        </section>
      )}
      {editor?.mode === 'view' && (
        <CustomerDetails
          kind={kind}
          key={editor.record.id}
          record={editor.record}
          assignees={assignees.data}
          close={() => setEditor(null)}
        />
      )}
      {editor && editor.mode !== 'view' && (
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
          save={(input) =>
            void applyChange({
              operation: 'save',
              input,
              ...(editor.mode === 'edit' && { id: editor.record.id }),
            })
          }
          close={() => {
            setEditor(null);
            setProblem('');
          }}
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
        <CustomerTable
          title={title}
          kind={kind}
          scope={scope}
          rows={list.data}
          assignees={assignees.data}
          busy={busy}
          view={(record) => showEditor({ mode: 'view', record })}
          edit={(record) => showEditor({ mode: 'edit', record })}
          archive={beginArchive}
          restore={(record) => {
            setEditor(null);
            setArchive(null);
            void applyChange({ operation: 'restore', id: record.id });
          }}
        />
      )}
      <OrganizationPagination
        list={list}
        label={`${title} pages`}
        disabled={busy}
      />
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

  return (
    <>
      <h1>{labels[kind].title}</h1>
      <CustomerFilterForm
        scope={scope}
        kind={kind}
        disabled={busy}
        apply={setFilters}
      />
      <CustomerList
        key={JSON.stringify(filters)}
        scope={scope}
        kind={kind}
        filters={filters}
        busy={busy}
        setBusy={setBusy}
      />
    </>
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
