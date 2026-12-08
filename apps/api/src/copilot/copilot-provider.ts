import { readDateOnly } from '../sales/sales-input.js';
import { taskPriorities } from '../work/work-input.js';

export const MAX_NOTE_LENGTH = 6000;
export const MAX_TASKS = 8;

export const providerKinds = ['disabled', 'rules', 'mock', 'openai'] as const;
export type ProviderKind = (typeof providerKinds)[number];

type FailureCode =
  | 'disabled'
  | 'misconfigured'
  | 'timeout'
  | 'rate_limited'
  | 'refused'
  | 'incomplete'
  | 'malformed'
  | 'unavailable'
  | 'cancelled';

export class CopilotProviderError extends Error {
  constructor(readonly code: FailureCode) {
    super(code);
  }
}

export interface CopilotProvider {
  kind: ProviderKind;
  process(
    note: string,
    signal?: AbortSignal,
  ): Promise<{
    output: unknown;
    usage?: { inputTokens: number; outputTokens: number };
  }>;
}

const disallowedText = /[\p{Cc}\p{Cs}]/u;

export function boundedText(
  value: unknown,
  max: number,
  allowEmpty = false,
): value is string {
  return (
    typeof value === 'string' &&
    value.length <= max &&
    (allowEmpty || Boolean(value.trim())) &&
    !disallowedText.test(value.replace(/[\r\n\t]/g, ''))
  );
}

function record(value: unknown, fields: readonly string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CopilotProviderError('malformed');
  }
  const candidate = value as Record<string, unknown>;
  const keys = Object.keys(candidate);
  if (
    keys.length !== fields.length ||
    keys.some((key) => !fields.includes(key))
  ) {
    throw new CopilotProviderError('malformed');
  }
  return candidate;
}

function readTask(value: unknown) {
  const { title, description, dueDate, datePhrase, priority, source } = record(
    value,
    ['title', 'description', 'dueDate', 'datePhrase', 'priority', 'source'],
  );
  const taskPriority = taskPriorities.find((option) => option === priority);
  if (
    !boundedText(title, 120) ||
    /[\r\n\t]/.test(title) ||
    !boundedText(description, 1000, true) ||
    !boundedText(source, 300) ||
    (datePhrase !== null && !boundedText(datePhrase, 100)) ||
    (priority !== null && !taskPriority)
  ) {
    throw new CopilotProviderError('malformed');
  }
  let calendarDate: string | null = null;
  if (dueDate !== null) {
    try {
      calendarDate = readDateOnly(dueDate, 'Due date')
        .toISOString()
        .slice(0, 10);
    } catch {
      throw new CopilotProviderError('malformed');
    }
  }
  return {
    title: title.trim(),
    description,
    dueDate: calendarDate,
    datePhrase,
    priority: taskPriority ?? null,
    source,
  };
}

export function readProviderOutput(
  value: unknown,
  note: string,
  kind: ProviderKind,
) {
  const { summary, tasks, warnings } = record(value, [
    'summary',
    'tasks',
    'warnings',
  ]);
  if (
    !boundedText(summary, 1600, true) ||
    !Array.isArray(tasks) ||
    tasks.length > MAX_TASKS ||
    !Array.isArray(warnings) ||
    warnings.length > 5
  ) {
    throw new CopilotProviderError('malformed');
  }
  const validatedWarnings = warnings.map((warning: unknown) => {
    if (!boundedText(warning, 250)) throw new CopilotProviderError('malformed');
    return warning;
  });
  const normalizedNote = note.replace(/\s+/g, ' ');
  const validatedTasks = tasks.map((task: unknown) => {
    const result = readTask(task);
    if (
      kind !== 'mock' &&
      (!normalizedNote.includes(result.source.replace(/\s+/g, ' ')) ||
        (kind === 'openai' &&
          result.datePhrase !== null &&
          !result.source
            .replace(/\s+/g, ' ')
            .includes(result.datePhrase.replace(/\s+/g, ' '))) ||
        (result.dueDate !== null && !result.source.includes(result.dueDate)))
    ) {
      throw new CopilotProviderError('malformed');
    }
    return result;
  });
  return { summary, tasks: validatedTasks, warnings: validatedWarnings };
}

export const disabledProvider: CopilotProvider = {
  kind: 'disabled',
  async process() {
    throw new CopilotProviderError('disabled');
  },
};

export const mockProvider: CopilotProvider = {
  kind: 'mock',
  async process() {
    return {
      output: {
        summary: 'Synthetic processing result for local verification.',
        tasks: [
          {
            title: 'Review the sample follow-up',
            description: 'Confirm the fictional follow-up before saving.',
            dueDate: null,
            datePhrase: null,
            priority: 'NORMAL',
            source: 'Synthetic sample, independent of submitted text.',
          },
        ],
        warnings: [],
      },
    };
  },
};
