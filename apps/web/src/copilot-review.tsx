import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { type CustomerAssignee } from './customer-api';
import {
  type CopilotApproval,
  type CopilotDraft,
  type CopilotSuggestion,
} from './copilot-api';
import { Icon } from './design';
import { taskPriorities } from './sales-api';
import { selectedValue } from './sales-values';

type TaskEdit = CopilotApproval['tasks'][number] & {
  assigneeId: string | null;
  selected: boolean;
  dismissed: boolean;
};
type SummaryEdit = {
  body: string;
  assigneeId: string | null;
  selected: boolean;
};
export type CopilotReviewValues = { tasks: TaskEdit[]; summary: SummaryEdit };

export function initialReview(draft: CopilotDraft): CopilotReviewValues {
  return {
    tasks: draft.tasks.map(
      ({ title, description, dueDate, priority }, index) => ({
        index,
        title,
        description,
        dueDate,
        priority: priority ?? 'NORMAL',
        assigneeId: null,
        selected: false,
        dismissed: false,
      }),
    ),
    summary: { selected: false, body: draft.summary, assigneeId: null },
  };
}

export function buildApproval(
  review: CopilotReviewValues,
  manager: boolean,
): CopilotApproval {
  const tasks = review.tasks
    .filter(({ selected }) => selected)
    .map(({ index, title, description, dueDate, priority, assigneeId }) => ({
      index,
      title: title.trim(),
      description: description.trim(),
      dueDate,
      priority,
      ...(manager && { assigneeId: assigneeId ?? null }),
    }));
  const { summary } = review;
  return {
    tasks,
    ...(summary.selected && {
      note: {
        body: summary.body.trim(),
        ...(manager && { assigneeId: summary.assigneeId }),
      },
    }),
  };
}

type Assignment = {
  manager: boolean;
  assignees: CustomerAssignee[] | undefined;
  assigneeId: string | null;
  selectAssignee: (value: string | null) => void;
};

function AssigneeField({
  manager,
  assignees,
  assigneeId,
  selectAssignee,
}: Assignment) {
  if (!manager) return <p className="copilot-hint">Assigned to you</p>;
  return (
    <label>
      Assigned to
      <select
        value={assigneeId ?? ''}
        disabled={!assignees}
        onChange={(event) => selectAssignee(event.currentTarget.value || null)}
      >
        <option value="">Unassigned</option>
        {assigneeId && !assignees?.some(({ id }) => id === assigneeId) && (
          <option value={assigneeId}>Previously selected assignee</option>
        )}
        {assignees?.map(({ id, displayName }) => (
          <option key={id} value={id}>
            {displayName}
          </option>
        ))}
      </select>
    </label>
  );
}

function SuggestedTask({
  task,
  suggestion,
  manager,
  assignees,
  edit,
}: {
  task: TaskEdit;
  suggestion: CopilotSuggestion;
  manager: boolean;
  assignees: CustomerAssignee[] | undefined;
  edit: (changes: Partial<TaskEdit>) => void;
}) {
  return (
    <fieldset className="copilot-task">
      <legend>Suggested task {task.index + 1}</legend>
      <div className="copilot-task-heading">
        <h3>{task.title.trim() || 'Untitled task'}</h3>
        {!task.dismissed && (
          <label className="copilot-checkbox">
            <input
              type="checkbox"
              checked={task.selected}
              onChange={(event) =>
                edit({ selected: event.currentTarget.checked })
              }
            />
            Include task {task.index + 1}
          </label>
        )}
      </div>
      {!task.dismissed && suggestion.source && (
        <details className="copilot-source">
          <summary>Source excerpt</summary>
          <blockquote>{suggestion.source}</blockquote>
        </details>
      )}
      {!task.dismissed && suggestion.datePhrase && (
        <p className="copilot-hint">
          Date in notes <strong>{suggestion.datePhrase}</strong>
          {!suggestion.dueDate && ' · Choose a due date if confirmed'}
        </p>
      )}
      {task.selected && (
        <div className="copilot-task-fields">
          <label className="copilot-field-wide">
            Task title
            <input
              required
              maxLength={120}
              value={task.title}
              onChange={(event) => edit({ title: event.currentTarget.value })}
            />
          </label>
          <label className="copilot-field-wide">
            Description
            <textarea
              rows={3}
              maxLength={1000}
              value={task.description}
              onChange={(event) =>
                edit({ description: event.currentTarget.value })
              }
            />
          </label>
          <label>
            Priority
            <select
              value={task.priority}
              onChange={(event) =>
                edit({
                  priority:
                    selectedValue(taskPriorities, event.currentTarget.value) ??
                    'NORMAL',
                })
              }
            >
              <option value="LOW">Low</option>
              <option value="NORMAL">Normal</option>
              <option value="HIGH">High</option>
            </select>
          </label>
          <label>
            Due date
            <input
              type="date"
              value={task.dueDate ?? ''}
              onChange={(event) =>
                edit({ dueDate: event.currentTarget.value || null })
              }
            />
          </label>
          <AssigneeField
            manager={manager}
            assignees={assignees}
            assigneeId={task.assigneeId}
            selectAssignee={(assigneeId) => edit({ assigneeId })}
          />
        </div>
      )}
      <button
        type="button"
        className="ui-secondary copilot-dismiss-task"
        onClick={() => edit({ dismissed: !task.dismissed, selected: false })}
      >
        {task.dismissed ? 'Restore' : 'Dismiss'} suggestion {task.index + 1}
      </button>
    </fieldset>
  );
}

export function CopilotReview({
  draft,
  review,
  update,
  manager,
  assignees,
  destination,
  originalNote,
  busy,
  frozen,
  dismiss,
  confirm,
  resume,
  assigneeFeedback,
}: {
  draft: CopilotDraft;
  review: CopilotReviewValues;
  update: (value: CopilotReviewValues) => void;
  manager: boolean;
  assignees?: CustomerAssignee[] | undefined;
  destination: string;
  originalNote: string;
  busy: boolean;
  frozen: boolean;
  dismiss: () => void;
  confirm: (input: CopilotApproval) => void;
  resume: () => void;
  assigneeFeedback?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => heading.current?.focus(), []);

  const count =
    review.tasks.filter(({ selected }) => selected).length +
    Number(review.summary.selected);
  const approval = buildApproval(review, manager);
  const valid =
    approval.tasks.every(({ title }) => title.length > 0) &&
    (!approval.note || approval.note.body.length > 0);

  return (
    <form
      className="copilot-review"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && valid && count > 0) confirm(approval);
      }}
    >
      <div className="copilot-panel-heading">
        <h2 ref={heading} tabIndex={-1}>
          Review suggestions
        </h2>
        <p className="copilot-destination">
          <span>Destination</span> {destination}
        </p>
        <p className="copilot-hint">
          Save your selections before refreshing or switching workspaces.
        </p>
      </div>
      <details className="copilot-original-note">
        <summary>Original meeting notes</summary>
        <p>{originalNote}</p>
      </details>
      {draft.warnings.length > 0 && (
        <ul className="copilot-warnings">
          {draft.warnings.map((warning, index) => (
            <li key={index}>{warning}</li>
          ))}
        </ul>
      )}
      <fieldset className="copilot-review-fields" disabled={busy || frozen}>
        <legend className="sales-visually-hidden">
          Select actions to save
        </legend>
        <section className="copilot-summary" aria-labelledby="copilot-summary">
          <h3 id="copilot-summary">Meeting summary</h3>
          {review.summary.selected ? (
            <>
              <label>
                Summary text
                <textarea
                  rows={4}
                  required
                  maxLength={1600}
                  value={review.summary.body}
                  onChange={(event) =>
                    update({
                      ...review,
                      summary: {
                        ...review.summary,
                        body: event.currentTarget.value,
                      },
                    })
                  }
                />
              </label>
              <AssigneeField
                manager={manager}
                assignees={assignees}
                assigneeId={review.summary.assigneeId}
                selectAssignee={(assigneeId) =>
                  update({
                    ...review,
                    summary: { ...review.summary, assigneeId },
                  })
                }
              />
            </>
          ) : (
            <p className="copilot-summary-body">
              {review.summary.body || 'There was no summary to review.'}
            </p>
          )}
          {draft.summary && (
            <label className="copilot-checkbox">
              <input
                type="checkbox"
                checked={review.summary.selected}
                onChange={(event) =>
                  update({
                    ...review,
                    summary: {
                      ...review.summary,
                      selected: event.currentTarget.checked,
                    },
                  })
                }
              />
              Save summary as a note
            </label>
          )}
        </section>
        {review.tasks.length > 0 ? (
          <div className="copilot-task-list">
            {review.tasks.map((task) => (
              <SuggestedTask
                key={task.index}
                task={task}
                suggestion={draft.tasks[task.index]!}
                manager={manager}
                assignees={assignees}
                edit={(changes) =>
                  update({
                    ...review,
                    tasks: review.tasks.map((candidate) =>
                      candidate.index === task.index
                        ? { ...candidate, ...changes }
                        : candidate,
                    ),
                  })
                }
              />
            ))}
          </div>
        ) : (
          <p className="copilot-empty">No clear follow-up tasks were found.</p>
        )}
        {assigneeFeedback}
      </fieldset>
      <div className="copilot-actions">
        {frozen ? (
          <button className="ui-primary" type="button" onClick={resume}>
            Resume approval
          </button>
        ) : (
          <>
            <button
              className="ui-primary"
              type="submit"
              disabled={!count || !valid || busy}
            >
              <Icon name="check" /> Review approval{count > 0 && ` (${count})`}
            </button>
            <button
              className="ui-secondary"
              type="button"
              disabled={busy}
              onClick={dismiss}
            >
              Dismiss draft
            </button>
          </>
        )}
      </div>
    </form>
  );
}
