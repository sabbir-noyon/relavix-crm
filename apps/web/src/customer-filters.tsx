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
import { customerStatus } from './customer-form-values';
import { type OrganizationScope } from './organization-scope';

export function CustomerFilterForm({
  scope,
  kind,
  disabled,
  apply,
}: {
  scope: OrganizationScope;
  kind: CustomerKind;
  disabled: boolean;
  apply: (filters: CustomerFilters) => void;
}) {
  const [company, setCompany] = useState<CustomerCompany | null>(null);
  const [lookupReset, setLookupReset] = useState(0);
  const form = useRef<HTMLFormElement>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const values = new FormData(event.currentTarget);
    apply({
      q: String(values.get('q') ?? '').trim(),
      archived: values.get('archived') === 'archived',
      status: customerStatus(values.get('status')),
      companyId: company?.id ?? '',
    });
  }

  return (
    <form
      className="panel form-grid customer-filters"
      aria-label="Record filters"
      ref={form}
      onSubmit={submit}
    >
      <label>
        Search records
        <input type="search" name="q" maxLength={160} />
      </label>
      <label>
        Record status
        <select name="archived">
          <option value="active">Active</option>
          <option value="archived">Archived</option>
        </select>
      </label>
      {kind === 'leads' && (
        <label>
          Filter by lead status
          <select name="status">
            <option value="">All lead statuses</option>
            {leadStatuses.map((status) => (
              <option key={status} value={status}>
                {leadStatusLabels[status]}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind !== 'companies' && (
        <CompanyPicker
          key={lookupReset}
          scope={scope}
          selection={company}
          choose={setCompany}
          emptyLabel="All companies"
          disabled={disabled}
          includeArchived
        />
      )}
      <div className="record-actions">
        <button type="submit" disabled={disabled}>
          Apply filters
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            form.current?.reset();
            setCompany(null);
            setLookupReset((reset) => reset + 1);
            apply(defaultCustomerFilters);
          }}
        >
          Clear filters
        </button>
      </div>
    </form>
  );
}
