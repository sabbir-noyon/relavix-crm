import { ApiError, apiRequest } from './api';
import { type RelatedIds, type TaskPriority } from './sales-api';

export type CopilotProvider = 'disabled' | 'rules' | 'mock' | 'openai';
export type CopilotStatus = {
  provider: CopilotProvider;
  available: boolean;
  maxInputLength: number;
};
export type CopilotSuggestion = {
  title: string;
  description: string;
  dueDate: string | null;
  datePhrase: string | null;
  priority: TaskPriority | null;
  source: string;
};
export type CopilotDraft = {
  draftId: string;
  summary: string;
  tasks: CopilotSuggestion[];
  warnings: string[];
};
export type CopilotApproval = {
  tasks: {
    index: number;
    title: string;
    description: string;
    dueDate: string | null;
    priority: TaskPriority;
    assigneeId?: string | null;
  }[];
  note?: { body: string; assigneeId?: string | null };
};
export type CopilotReceipt = {
  created: { kind: 'tasks' | 'notes'; id: string }[];
};

function copilotPath(organizationId: string, suffix = ''): `/${string}` {
  return `/organizations/${encodeURIComponent(organizationId)}/copilot${suffix}`;
}

export function readCopilotStatus(organizationId: string, signal: AbortSignal) {
  return apiRequest<CopilotStatus>(copilotPath(organizationId), { signal });
}

export function processCopilotNotes(
  organizationId: string,
  body: { note: string; related?: RelatedIds },
  signal: AbortSignal,
) {
  return apiRequest<CopilotDraft>(copilotPath(organizationId, '/process'), {
    method: 'POST',
    signal,
    body,
  });
}

export function approveCopilotDraft(
  organizationId: string,
  draftId: string,
  body: CopilotApproval & { approvalKey: string },
  signal: AbortSignal,
) {
  return apiRequest<CopilotReceipt>(
    copilotPath(organizationId, `/${encodeURIComponent(draftId)}/approve`),
    { method: 'POST', body, signal },
  );
}

export function dismissCopilotDraft(
  organizationId: string,
  draftId: string,
  signal: AbortSignal,
) {
  return apiRequest<void>(
    copilotPath(organizationId, `/${encodeURIComponent(draftId)}/dismiss`),
    { method: 'POST', signal },
  );
}

export function approvalMayHaveSucceeded(error: unknown) {
  return !(error instanceof ApiError) || error.status >= 500;
}

type CopilotAction = 'process' | 'approve' | 'dismiss';

export function copilotErrorMessage(action: CopilotAction, error: unknown) {
  const status = error instanceof ApiError ? error.status : undefined;
  if (status === 401 || status === 403)
    return 'Your session or permissions changed. Check your workspace access.';
  if (status === 404)
    return 'This draft, related record, or assignee is unavailable. Check your selections or start a new draft.';
  if (status === 409)
    return 'This draft changed or expired. Check Tasks and Notes before starting a new draft.';
  if (status === 400) return 'Check the fields you entered and try again.';
  if (status === 429)
    return 'The processing limit was reached. Try again later.';
  if (action === 'approve' && approvalMayHaveSucceeded(error))
    return 'The approval result could not be confirmed. Retry the same approval to recover its result.';
  if (status === 504) return 'Processing timed out. Your notes are still here.';
  if (status === 422)
    return 'The processing engine could not review these notes. Check the content and try again.';
  if (action === 'process')
    return 'The processing engine could not return a result. Your notes are still here.';
  return 'Could not dismiss this draft. Try again.';
}
