import { useState } from 'react';
import { defaultCustomerFilters, readCustomers } from './customer-api';
import { Icon } from './design';
import {
  OrganizationPageError,
  OrganizationPagination,
  useOrganizationPage,
} from './organization-page';
import { type OrganizationScope } from './organization-scope';
import { readSalesRecords } from './sales-api';
import {
  type RelatedChoice,
  type RelatedKind,
  relatedLabels,
} from './sales-values';

type Picker = {
  scope: OrganizationScope;
  kind: RelatedKind;
  selected: RelatedChoice | null;
  choose: (record: RelatedChoice | null) => void;
  disabled: boolean;
};

function RelatedResults({
  scope,
  kind,
  selected,
  choose,
  disabled,
  q,
}: Picker & { q: string }) {
  const label = relatedLabels[kind];
  const result = useOrganizationPage(
    scope,
    'sales-related-picker',
    async (organizationId, after, signal) => {
      if (kind === 'deals') {
        const rows = await readSalesRecords(
          organizationId,
          'deals',
          { q },
          after,
          signal,
        );
        return rows.map(({ id, title, archivedAt }) => ({
          id,
          label: title,
          archivedAt,
        }));
      }
      const rows = await readCustomers(
        organizationId,
        kind,
        { ...defaultCustomerFilters, q },
        after,
        signal,
      );
      return rows.map(({ id, name, archivedAt }) => ({
        id,
        label: name,
        archivedAt,
      }));
    },
    { kind, q },
  );
  const matches = result.isError ? [] : (result.data ?? []);
  const options =
    selected && !matches.some(({ id }) => id === selected.id)
      ? [selected, ...matches]
      : matches;

  return (
    <>
      <label>
        {label}
        <select
          value={selected?.id ?? ''}
          disabled={disabled}
          onChange={(event) =>
            choose(
              options.find(({ id }) => id === event.currentTarget.value) ??
                null,
            )
          }
        >
          <option value="">No {label.toLowerCase()}</option>
          {options.map((record) => (
            <option key={record.id} value={record.id}>
              {record.label}
              {record.archivedAt ? ' (archived)' : ''}
            </option>
          ))}
        </select>
      </label>
      {result.isError ? (
        <OrganizationPageError
          list={result}
          message={`Could not load ${kind}.`}
        />
      ) : !result.data ? (
        <p role="status">Loading {kind}…</p>
      ) : result.data.length === 0 ? (
        <p>No {kind} match this search.</p>
      ) : null}
      <OrganizationPagination
        list={result}
        label={`${label} choices pages`}
        disabled={disabled}
      />
    </>
  );
}

export function SalesRelatedPicker(picker: Picker) {
  const [term, setTerm] = useState('');
  const [q, setQuery] = useState('');
  return (
    <fieldset className="sales-picker">
      <legend>{relatedLabels[picker.kind]} lookup</legend>
      <div className="sales-picker-search">
        <label>
          Find {relatedLabels[picker.kind].toLowerCase()}
          <input
            type="search"
            maxLength={160}
            value={term}
            disabled={picker.disabled}
            onChange={(event) => setTerm(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                setQuery(term.trim());
              }
            }}
          />
        </label>
        <button
          className="ui-secondary"
          type="button"
          disabled={picker.disabled}
          onClick={() => setQuery(term.trim())}
        >
          <Icon name="search" size={14} /> Search {picker.kind}
        </button>
      </div>
      <RelatedResults
        key={JSON.stringify([picker.kind, q])}
        {...picker}
        q={q}
      />
    </fieldset>
  );
}
