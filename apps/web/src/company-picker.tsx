import { useState } from 'react';
import {
  type CustomerCompany,
  defaultCustomerFilters,
  readCustomers,
} from './customer-api';
import { Icon } from './design';
import {
  OrganizationPageError,
  OrganizationPagination,
  useOrganizationPage,
} from './organization-page';
import { type OrganizationScope } from './organization-scope';

type SelectionProps = {
  scope: OrganizationScope;
  selection: CustomerCompany | null;
  choose: (company: CustomerCompany | null) => void;
  emptyLabel: string;
  disabled: boolean;
};

function CompanyMatches({
  scope,
  selection,
  choose,
  emptyLabel,
  disabled,
  q,
  archived,
}: SelectionProps & { q: string; archived: boolean }) {
  const filters = { ...defaultCustomerFilters, q, archived };
  const matches = useOrganizationPage(
    scope,
    'company-picker',
    (organizationId, after, signal) =>
      readCustomers(organizationId, 'companies', filters, after, signal),
    filters,
  );
  const results = matches.isError ? [] : (matches.data ?? []);
  const options =
    selection && !results.some(({ id }) => id === selection.id)
      ? [selection, ...results]
      : results;

  return (
    <div className="customer-company-results">
      <label>
        Company
        <select
          value={selection?.id ?? ''}
          disabled={disabled}
          onChange={(event) => {
            const selected = options.find(
              ({ id }) => id === event.currentTarget.value,
            );
            choose(
              selected
                ? {
                    id: selected.id,
                    name: selected.name,
                    archivedAt: selected.archivedAt,
                  }
                : null,
            );
          }}
        >
          <option value="">{emptyLabel}</option>
          {options.map((company) => (
            <option key={company.id} value={company.id}>
              {company.name}
              {company.archivedAt ? ' (archived)' : ''}
            </option>
          ))}
        </select>
      </label>
      {matches.isError ? (
        <OrganizationPageError
          list={matches}
          message="Could not load companies."
        />
      ) : !matches.data ? (
        <p role="status">Loading companies…</p>
      ) : matches.data.length === 0 ? (
        <p>No companies match this search.</p>
      ) : null}
      <OrganizationPagination
        list={matches}
        label="Company choices pages"
        disabled={disabled}
      />
    </div>
  );
}

export function CompanyPicker({
  includeArchived = false,
  ...selection
}: SelectionProps & { includeArchived?: boolean }) {
  const [term, setTerm] = useState('');
  const [q, setQuery] = useState('');
  const [archived, setArchived] = useState(false);

  return (
    <fieldset className="customer-company-lookup">
      <legend>Company lookup</legend>
      <div className="customer-company-search">
        <label>
          Find company
          <input
            type="search"
            value={term}
            maxLength={160}
            disabled={selection.disabled}
            onChange={(event) => setTerm(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                setQuery(term.trim());
              }
            }}
          />
        </label>
        {includeArchived && (
          <label>
            Company records
            <select
              value={archived ? 'archived' : 'active'}
              disabled={selection.disabled}
              onChange={(event) =>
                setArchived(event.currentTarget.value === 'archived')
              }
            >
              <option value="active">Active companies</option>
              <option value="archived">Archived companies</option>
            </select>
          </label>
        )}
        <button
          type="button"
          className="ui-secondary"
          disabled={selection.disabled}
          onClick={() => setQuery(term.trim())}
        >
          <Icon name="search" size={15} />
          Search companies
        </button>
      </div>
      <CompanyMatches
        key={JSON.stringify([q, archived])}
        {...selection}
        q={q}
        archived={archived}
      />
    </fieldset>
  );
}
