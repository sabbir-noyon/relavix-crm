import { type FormEvent, useState } from 'react';
import { type CustomerAssignee } from './customer-api';
import { type OrganizationScope } from './organization-scope';
import { canManageTeam } from './roles';
import {
  type PipelineStage,
  type SalesInput,
  type SalesKind,
  type SalesRecord,
  currencies,
  taskPriorities,
  taskStatuses,
} from './sales-api';
import { SalesRelatedPicker } from './sales-related-picker';
import {
  type RelatedKind,
  type SalesRelation,
  dealRelatedKinds,
  recordRelation,
  readSalesForm,
  relatedKinds,
  relatedLabels,
  selectedValue,
  validMoney,
} from './sales-values';

function SalesRelations({
  scope,
  kind,
  relations,
  setRelations,
  busy,
}: {
  scope: OrganizationScope;
  kind: SalesKind;
  relations: SalesRelation[];
  setRelations: (relations: SalesRelation[]) => void;
  busy: boolean;
}) {
  if (kind === 'deals') {
    return dealRelatedKinds.map((target) => (
      <SalesRelatedPicker
        key={target}
        scope={scope}
        kind={target}
        disabled={busy}
        selected={relations.find(({ kind }) => kind === target)?.choice ?? null}
        choose={(choice) =>
          setRelations(
            relations.map((relation) =>
              relation.kind === target ? { kind: target, choice } : relation,
            ),
          )
        }
      />
    ));
  }

  const relation = relations.find(({ choice }) => choice) ?? relations[0];
  return (
    <>
      <label>
        Related record type
        <select
          value={relation?.kind ?? ''}
          disabled={busy}
          onChange={(event) => {
            const target = selectedValue(
              relatedKinds,
              event.currentTarget.value,
            );
            setRelations(target ? [{ kind: target, choice: null }] : []);
          }}
        >
          <option value="">No related record</option>
          {relatedKinds.map((kind) => (
            <option key={kind} value={kind}>
              {relatedLabels[kind]}
            </option>
          ))}
        </select>
      </label>
      {relation && (
        <SalesRelatedPicker
          key={relation.kind}
          scope={scope}
          kind={relation.kind}
          disabled={busy}
          selected={relation.choice}
          choose={(choice) => setRelations([{ kind: relation.kind, choice }])}
        />
      )}
    </>
  );
}

export function SalesForm({
  scope,
  kind,
  singular,
  record,
  stages,
  assignees,
  assigneeError,
  retryAssignees,
  busy,
  save,
  close,
}: {
  scope: OrganizationScope;
  kind: SalesKind;
  singular: string;
  record: SalesRecord | undefined;
  stages: PipelineStage[];
  assignees: CustomerAssignee[] | undefined;
  assigneeError: boolean;
  retryAssignees: () => void;
  busy: boolean;
  save: (input: SalesInput) => void;
  close: () => void;
}) {
  const [relations, setRelations] = useState<SalesRelation[]>(() => {
    const initial = (targets: readonly RelatedKind[]) =>
      targets.map((kind) => ({ kind, choice: recordRelation(record, kind) }));
    return kind === 'deals'
      ? initial(dealRelatedKinds)
      : initial(relatedKinds).filter(({ choice }) => choice);
  });
  const [validation, setValidation] = useState('');
  const manager = canManageTeam(scope.membership.role);
  const title = record ? `Edit ${singular}` : `Create ${singular}`;
  const existingAssignee = record?.assigneeId;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const input = readSalesForm(
      kind,
      new FormData(event.currentTarget),
      manager,
      relations,
      record,
    );
    if (!input.title || (kind === 'notes' && !input.body?.trim())) {
      setValidation(
        kind === 'notes' ? 'Enter a title and note body.' : 'Enter a title.',
      );
      return;
    }
    if (
      kind === 'deals' &&
      (!input.value || !validMoney(input.value, input.currency))
    ) {
      setValidation(
        input.currency === 'JPY'
          ? 'Enter a whole yen value with up to 12 digits.'
          : 'Enter a nonnegative decimal value with up to 12 whole digits and two decimal places.',
      );
      return;
    }
    setValidation('');
    save(input);
  }

  return (
    <form className="sales-editor-form" autoComplete="off" onSubmit={submit}>
      <fieldset className="sales-form-fields" disabled={busy}>
        <legend className="sales-visually-hidden">{title}</legend>
        <label className="sales-field-wide">
          Title
          <input
            name="title"
            maxLength={160}
            defaultValue={record?.title ?? ''}
            required
          />
        </label>
        {kind === 'deals' && (
          <>
            <label>
              Value
              <input
                name="value"
                inputMode="decimal"
                maxLength={15}
                defaultValue={record?.value ?? ''}
                required
              />
            </label>
            <label>
              Currency
              <select name="currency" defaultValue={record?.currency ?? 'USD'}>
                {currencies.map((currency) => (
                  <option key={currency}>{currency}</option>
                ))}
              </select>
            </label>
            {!record && (
              <label>
                Pipeline stage
                <select
                  name="stageId"
                  defaultValue={stages[0]?.id ?? ''}
                  required
                >
                  {stages.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Expected close date
              <input
                type="date"
                name="expectedCloseDate"
                defaultValue={record?.expectedCloseDate ?? ''}
              />
            </label>
          </>
        )}
        {kind === 'tasks' && (
          <>
            <label className="sales-field-wide">
              Description
              <textarea
                name="description"
                rows={4}
                maxLength={4000}
                defaultValue={record?.description ?? ''}
              />
            </label>
            <label>
              Task status
              <select name="status" defaultValue={record?.status ?? 'OPEN'}>
                {taskStatuses.map((status) => (
                  <option key={status} value={status}>
                    {status === 'DONE' ? 'Done' : 'Open'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Priority
              <select
                name="priority"
                defaultValue={record?.priority ?? 'NORMAL'}
              >
                {taskPriorities.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority[0]}
                    {priority.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Due date
              <input
                name="dueDate"
                type="date"
                defaultValue={record?.dueDate ?? ''}
              />
            </label>
          </>
        )}
        {kind === 'notes' && (
          <label className="sales-field-wide">
            Note body
            <textarea
              name="body"
              rows={6}
              maxLength={10000}
              defaultValue={record?.body ?? ''}
              required
            />
          </label>
        )}
        <SalesRelations
          scope={scope}
          kind={kind}
          relations={relations}
          setRelations={setRelations}
          busy={busy}
        />
        {manager && (
          <>
            <label>
              Assigned to
              <select
                name="assigneeId"
                defaultValue={existingAssignee ?? ''}
                disabled={!assignees || busy}
              >
                <option value="">Unassigned</option>
                {existingAssignee &&
                  !assignees?.some(({ id }) => id === existingAssignee) && (
                    <option value={existingAssignee}>Current assignee</option>
                  )}
                {assignees?.map(({ id, displayName }) => (
                  <option key={id} value={id}>
                    {displayName}
                  </option>
                ))}
              </select>
            </label>
            {assigneeError && (
              <button
                className="ui-secondary"
                type="button"
                onClick={retryAssignees}
              >
                Retry assignees
              </button>
            )}
          </>
        )}
        {validation && (
          <p className="sales-field-wide sales-feedback" role="alert">
            {validation}
          </p>
        )}
      </fieldset>
      <div className="sales-actions sales-editor-actions">
        <button className="ui-primary" type="submit" disabled={busy}>
          {busy ? 'Saving…' : record ? 'Save changes' : title}
        </button>
        <button
          className="ui-secondary"
          type="button"
          disabled={busy}
          onClick={close}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
