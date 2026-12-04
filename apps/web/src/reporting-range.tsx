import { type CreationRange } from './reporting-api';

export function readCreationRange(data: FormData): CreationRange | null {
  const from = String(data.get('from') ?? '');
  const to = String(data.get('to') ?? '');
  const expectedFormat = /^\d{4}-\d{2}-\d{2}$/u;
  if (
    (from && !expectedFormat.test(from)) ||
    (to && !expectedFormat.test(to)) ||
    (from && to && from >= to)
  ) {
    return null;
  }
  return { ...(from && { from }), ...(to && { to }) };
}

export function CreationDateFields() {
  return (
    <fieldset className="insight-date-fields">
      <legend>Creation dates (UTC)</legend>
      <div className="inline-form">
        <label>
          From (included)
          <input type="date" name="from" />
        </label>
        <label>
          Before (excluded)
          <input type="date" name="to" />
        </label>
      </div>
    </fieldset>
  );
}
