import { type FormEvent, useRef, useState } from 'react';
import { CompanyPicker } from './company-picker';
import {
  type CustomerCompany,
  type CustomerFilters,
  type CustomerKind,
  defaultCustomerFilters,
  leadStatusLabels,
  leadStatuses,
} from './customer-api';
import { Icon } from './design';
import { type OrganizationScope } from './organization-scope';

export function CustomerFilterForm({
  scope,
  kind,
  disabled,
  apply,
  filters,
}: {
  scope: OrganizationScope;
  kind: CustomerKind;
  disabled: boolean;
  apply: (filters: CustomerFilters) => void;
  filters: CustomerFilters;
}) {
  const [company, setCompany] = useState<CustomerCompany | null>(null);
  const [appliedCompany, setAppliedCompany] = useState<CustomerCompany | null>(
    null,
  );
  const [lookupReset, setLookupReset] = useState(0);
  const form = useRef<HTMLFormElement>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const values = new FormData(event.currentTarget);
    setAppliedCompany(company);
    apply({
      q: String(values.get('q') ?? '').trim(),
      archived: values.get('archived') === 'archived',
      status: filters.status,
      companyId: company?.id ?? '',
    });
  }

  return (
    <form
      className="customer-filterbar"
      aria-label="Record filters"
      ref={form}
      onSubmit={submit}
    >
      {kind === 'leads' && (
        <div
          className="customer-status-tabs"
          role="group"
          aria-label="Lead status"
        >
          {(['', ...leadStatuses] as const).map((status) => (
            <button
              key={status}
              type="button"
              aria-pressed={filters.status === status}
              disabled={disabled}
              onClick={() => apply({ ...filters, status })}
            >
              {status ? leadStatusLabels[status] : 'All leads'}
            </button>
          ))}
        </div>
      )}
      <div className="customer-toolbar">
        <label className="customer-search">
          <Icon name="search" size={15} />
          <span>Search records</span>
          <input
            type="search"
            name="q"
            maxLength={160}
            placeholder={
              kind === 'companies'
                ? 'Search company name'
                : 'Search name or email'
            }
            disabled={disabled}
          />
        </label>
        <label className="customer-toolbar-field">
          Record status
          <select name="archived" disabled={disabled}>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </select>
        </label>
        {kind !== 'companies' && (
          <details className="customer-company-filter">
            <summary className="ui-secondary">
              Company filter
              <Icon name="chevron-right" size={14} />
            </summary>
            <CompanyPicker
              key={lookupReset}
              scope={scope}
              selection={company}
              choose={setCompany}
              emptyLabel="All companies"
              disabled={disabled}
              includeArchived
            />
          </details>
        )}
        <div className="customer-toolbar-actions">
          <button type="submit" className="ui-secondary" disabled={disabled}>
            Apply filters
          </button>
          <button
            type="button"
            className="customer-clear"
            disabled={disabled}
            onClick={() => {
              form.current?.reset();
              setCompany(null);
              setAppliedCompany(null);
              setLookupReset((reset) => reset + 1);
              apply(defaultCustomerFilters);
            }}
          >
            Clear filters
          </button>
        </div>
      </div>
      {(filters.q || filters.archived || filters.status || appliedCompany) && (
        <ul className="customer-applied" aria-label="Applied filters">
          {filters.q && <li className="ui-badge">Search · {filters.q}</li>}
          {filters.archived && <li className="ui-badge">Archived records</li>}
          {filters.status && (
            <li className="ui-badge">{leadStatusLabels[filters.status]}</li>
          )}
          {appliedCompany && (
            <li className="ui-badge">Company · {appliedCompany.name}</li>
          )}
        </ul>
      )}
    </form>
  );
}
