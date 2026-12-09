import { useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiError } from './api';
import {
  approvalMayHaveSucceeded,
  approveCopilotDraft,
  copilotErrorMessage,
  dismissCopilotDraft,
  processCopilotNotes,
  readCopilotStatus,
  type CopilotApproval,
  type CopilotDraft,
  type CopilotProvider,
  type CopilotReceipt,
} from './copilot-api';
import {
  CopilotReview,
  initialReview,
  type CopilotReviewValues,
} from './copilot-review';
import { readCustomerAssignees } from './customer-api';
import { Icon, PageHeader, RecordOverlay } from './design';
import {
  organizationKey,
  RetryPanel,
  useOrganizationRequest,
  useOrganizationResource,
  type OrganizationScope,
} from './organization-scope';
import { canManageTeam } from './roles';
import { SalesRelatedPicker } from './sales-related-picker';
import {
  relatedKinds,
  relatedLabels,
  relationIds,
  selectedValue,
  type SalesRelation,
} from './sales-values';
import { useSession } from './session';
import './copilot.css';

const engines: Record<CopilotProvider, { name: string; description: string }> =
  {
    rules: {
      name: 'Local rules',
      description:
        'Deterministic text processing finds explicit follow-up actions. Meeting notes stay on the Relavix server.',
    },
    mock: {
      name: 'Simulated results',
      description:
        'This engine returns fictional suggestions for verification. Review all content before saving.',
    },
    openai: {
      name: 'OpenAI',
      description:
        'When configured and authorized, processing sends only the submitted meeting notes to OpenAI.',
    },
    disabled: {
      name: 'Disabled',
      description:
        'Copilot is turned off. All other CRM features are available.',
    },
  };

type ReviewState = {
  draft: CopilotDraft;
  values: CopilotReviewValues;
  destination: string;
};

type Confirmation = {
  input: CopilotApproval & { approvalKey: string };
  visible: boolean;
  uncertain: boolean;
};

function RelatedRecordForm({
  scope,
  relation,
  disabled,
  choose,
}: {
  scope: OrganizationScope;
  relation: SalesRelation | undefined;
  disabled: boolean;
  choose: (value: SalesRelation | undefined) => void;
}) {
  return (
    <div className="copilot-relationship">
      <label>
        Related record type
        <select
          value={relation?.kind ?? ''}
          onChange={(event) => {
            const kind = selectedValue(relatedKinds, event.currentTarget.value);
            choose(kind ? { kind, choice: null } : undefined);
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
          selected={relation.choice}
          choose={(choice) => choose({ ...relation, choice })}
          disabled={disabled}
        />
      )}
    </div>
  );
}

function ManagerReview({
  scope,
  ...review
}: Omit<Parameters<typeof CopilotReview>[0], 'assignees' | 'manager'> & {
  scope: OrganizationScope;
}) {
  const assignees = useOrganizationResource(
    scope,
    'customer-assignees',
    readCustomerAssignees,
  );
  return (
    <CopilotReview
      {...review}
      manager
      assignees={assignees.isError ? undefined : assignees.data}
      assigneeFeedback={
        assignees.isError ? (
          <div className="copilot-actions">
            <p role="alert">Could not load assignees.</p>
            <button
              className="ui-secondary"
              type="button"
              onClick={() => void assignees.refetch()}
            >
              Retry assignees
            </button>
          </div>
        ) : assignees.isPending ? (
          <p role="status" className="copilot-hint">
            Loading assignees…
          </p>
        ) : null
      }
    />
  );
}

type SavedRecord = CopilotReceipt['created'][number] & { title: string };

function ResultLinks({ records }: { records: SavedRecord[] }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => heading.current?.focus(), []);

  return (
    <section className="copilot-result" aria-labelledby="copilot-result-title">
      <h2 id="copilot-result-title" ref={heading} tabIndex={-1}>
        <Icon name="check" /> Approved records saved
      </h2>
      <ul>
        {records.map(({ id, kind, title }) => (
          <li key={id}>
            <Link
              className="copilot-result-link"
              to={`/${kind}?record=${encodeURIComponent(id)}`}
            >
              <Icon name={kind} />
              <span>
                <small>{kind === 'tasks' ? 'Task' : 'Note'}</small>
                {title}
              </span>
              <Icon name="arrow" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CopilotWorkspace({ scope }: { scope: OrganizationScope }) {
  const status = useOrganizationResource(scope, 'copilot', readCopilotStatus);
  const organizationId = scope.membership.organizationId;
  const organizationName = scope.membership.organizationName;
  const manager = canManageTeam(scope.membership.role);
  const request = useOrganizationRequest();
  const client = useQueryClient();
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState<'process' | 'approve' | 'dismiss' | null>(
    null,
  );
  const [note, setNote] = useState('');
  const [relation, setRelation] = useState<SalesRelation>();
  const [review, setReview] = useState<ReviewState>();
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [receipt, setReceipt] = useState<SavedRecord[]>();
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');

  useLayoutEffect(() => () => pending.current?.abort(), []);

  async function run<T>(
    action: NonNullable<typeof busy>,
    execute: (signal: AbortSignal) => Promise<T>,
    complete: (result: T) => void,
    fail?: (error: unknown) => void,
  ) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(action);
    setNotice('');
    setProblem('');
    try {
      const result = await request(() => execute(controller.signal));
      if (!controller.signal.aborted) complete(result);
    } catch (error) {
      if (!controller.signal.aborted) {
        setProblem(copilotErrorMessage(action, error));
        fail?.(error);
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(null);
    }
  }

  function process() {
    if (!status.data?.available || review || !note.trim()) return;
    if (relation && !relation.choice) {
      setProblem('Select a related record or choose No related record.');
      return;
    }
    const target = relation?.choice;
    const destination =
      relation && target
        ? `${organizationName} / ${relatedLabels[relation.kind]} / ${target.label}`
        : organizationName;
    setReceipt(undefined);
    void run(
      'process',
      (signal) =>
        processCopilotNotes(
          organizationId,
          {
            note,
            ...(relation &&
              target && {
                related: { [relationIds[relation.kind]]: target.id },
              }),
          },
          signal,
        ),
      (draft) => {
        setReview({ draft, values: initialReview(draft), destination });
        setNotice(
          draft.tasks.length
            ? 'Suggestions are ready to review.'
            : 'Review complete. No clear follow-up tasks were found.',
        );
      },
    );
  }

  function approve() {
    if (!review || !confirmation) return;
    void run(
      'approve',
      (signal) =>
        approveCopilotDraft(
          organizationId,
          review.draft.draftId,
          confirmation.input,
          signal,
        ),
      (result) => {
        setReceipt(
          result.created.map(({ id, kind }, index) => ({
            id,
            kind,
            title:
              kind === 'notes'
                ? 'Meeting summary'
                : (confirmation.input.tasks[index]?.title ?? 'Saved task'),
          })),
        );
        setNotice('Approved records saved.');
        setReview(undefined);
        setConfirmation(undefined);
        setNote('');
        setRelation(undefined);
        for (const resource of [
          'tasks',
          'notes',
          'activity',
          'reports-overview',
        ] as const) {
          void client.invalidateQueries({
            queryKey: organizationKey(scope, resource),
          });
        }
      },
      (error) => {
        const uncertain = approvalMayHaveSucceeded(error);
        setConfirmation({ ...confirmation, uncertain });
      },
    );
  }

  function dismiss() {
    if (!review) return;
    void run(
      'dismiss',
      async (signal) => {
        try {
          await dismissCopilotDraft(
            organizationId,
            review.draft.draftId,
            signal,
          );
        } catch (error) {
          if (!(error instanceof ApiError && [404, 410].includes(error.status)))
            throw error;
        }
      },
      () => {
        setReview(undefined);
        setNotice('Draft cleared.');
      },
    );
  }

  function closeConfirmation() {
    if (confirmation?.uncertain) {
      setConfirmation({ ...confirmation, visible: false });
    } else {
      setProblem('');
      setConfirmation(undefined);
    }
  }

  if (status.isError)
    return (
      <RetryPanel
        message="Could not load Copilot availability."
        retry={() => void status.refetch()}
      />
    );
  if (!status.data)
    return (
      <p className="ui-state" role="status">
        Checking Copilot availability…
      </p>
    );

  const { provider, available, maxInputLength } = status.data;
  const engine = engines[provider];
  const reviewProps = review && {
    draft: review.draft,
    review: review.values,
    update: (values: CopilotReviewValues) => setReview({ ...review, values }),
    destination: review.destination,
    originalNote: note,
    busy: busy !== null,
    frozen: confirmation?.uncertain ?? false,
    confirm: (input: CopilotApproval) =>
      setConfirmation({
        input: { ...input, approvalKey: crypto.randomUUID() },
        visible: true,
        uncertain: false,
      }),
    dismiss,
    resume: () => {
      if (confirmation) setConfirmation({ ...confirmation, visible: true });
    },
  };

  return (
    <>
      <aside className="copilot-engine" aria-label="Processing engine">
        <h2>
          <Icon name="shield" /> {engine.name}
        </h2>
        <p>{engine.description}</p>
        {!available && provider !== 'disabled' && (
          <p role="status">This processing engine is currently unavailable.</p>
        )}
      </aside>
      {receipt && <ResultLinks records={receipt} />}
      <p
        className={receipt ? 'sales-visually-hidden' : 'copilot-notice'}
        role="status"
      >
        {notice}
      </p>
      {problem && !confirmation?.visible && (
        <p className="copilot-problem" role="alert">
          {problem}
        </p>
      )}
      {reviewProps ? (
        manager ? (
          <ManagerReview scope={scope} {...reviewProps} />
        ) : (
          <CopilotReview manager={false} {...reviewProps} />
        )
      ) : (
        available && (
          <div className="copilot-grid">
            <form
              className="copilot-input"
              autoComplete="off"
              onSubmit={(event) => {
                event.preventDefault();
                process();
              }}
            >
              <h2>Meeting notes</h2>
              <fieldset disabled={busy !== null}>
                <legend className="sales-visually-hidden">
                  Notes and destination
                </legend>
                <label>
                  Notes to process
                  <textarea
                    rows={10}
                    value={note}
                    maxLength={maxInputLength}
                    placeholder="Action: Send the updated proposal by 2026-12-14."
                    onChange={(event) => setNote(event.currentTarget.value)}
                    aria-describedby="copilot-note-limit"
                    required
                  />
                </label>
                <p className="copilot-hint" id="copilot-note-limit">
                  {note.length.toLocaleString()} /{' '}
                  {maxInputLength.toLocaleString()} characters. Include
                  commitments and dates as discussed.
                </p>
                <RelatedRecordForm
                  scope={scope}
                  relation={relation}
                  disabled={busy !== null}
                  choose={setRelation}
                />
                <button
                  className="ui-primary"
                  type="submit"
                  disabled={!note.trim()}
                >
                  <Icon name="arrow" />{' '}
                  {busy === 'process' ? 'Processing…' : 'Process notes'}
                </button>
              </fieldset>
            </form>
            <section className="copilot-empty" aria-label="Review suggestions">
              <Icon name="tasks" size={22} />
              <h2>
                {busy === 'process' ? 'Reviewing notes…' : 'Review suggestions'}
              </h2>
              <p>
                {busy === 'process'
                  ? 'Follow-up suggestions will appear here.'
                  : 'Review a summary and suggested tasks here after processing your notes.'}
              </p>
            </section>
          </div>
        )
      )}
      {confirmation?.visible && review && (
        <RecordOverlay
          title="Approve selected actions?"
          variant="dialog"
          dismissible={busy !== 'approve'}
          onClose={closeConfirmation}
        >
          <p className="copilot-hint copilot-confirmation-copy">
            Save{' '}
            {confirmation.input.tasks.length > 0 &&
              `${confirmation.input.tasks.length} ${confirmation.input.tasks.length === 1 ? 'task' : 'tasks'}`}
            {confirmation.input.note &&
              (confirmation.input.tasks.length > 0
                ? ' and one meeting summary note'
                : 'one meeting summary note')}{' '}
            in <strong>{review.destination}</strong>.
          </p>
          {problem && (
            <p className="copilot-problem" role="alert">
              {problem}
            </p>
          )}
          <div className="copilot-actions">
            <button
              className="ui-primary"
              type="button"
              disabled={busy === 'approve'}
              onClick={approve}
            >
              {busy === 'approve'
                ? 'Saving…'
                : confirmation.uncertain
                  ? 'Retry same approval'
                  : 'Approve and save'}
            </button>
            <button
              className="ui-secondary"
              type="button"
              disabled={busy === 'approve'}
              onClick={closeConfirmation}
            >
              {confirmation.uncertain ? 'Close' : 'Back to review'}
            </button>
          </div>
        </RecordOverlay>
      )}
    </>
  );
}

export function CopilotPage({ scope }: { scope: OrganizationScope }) {
  const { changing } = useSession();
  return (
    <div className="copilot-page">
      <PageHeader
        title="Copilot"
        description="Turn meeting notes into a summary and reviewable follow-up tasks."
      />
      {changing ? (
        <p role="status" className="ui-state">
          Updating your workspace…
        </p>
      ) : (
        <CopilotWorkspace scope={scope} />
      )}
    </div>
  );
}
