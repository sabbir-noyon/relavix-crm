import { readDateOnly } from '../sales/sales-input.js';
import { MAX_TASKS, type CopilotProvider } from './copilot-provider.js';

const maxWarnings = 5;
const actionMarker =
  /^(?:actions?|action items?|next steps?|to[ -]do|follow[ -]ups?)\s*:\s*/i;
const sectionHeading =
  /^(?:actions?|action items?|next steps?|to[ -]do|follow[ -]ups?)\s*:?$/i;
const bullet = /^(?:[-*•]|\d+[.)]|\[[ x]\])\s+/i;
const commitment =
  /^(?:[\p{L}][\p{L}'’-]*(?:\s+[\p{L}][\p{L}'’-]*){0,4}\s+(?:(?:has\s+)?agreed to|committed to|will|(?:needs?|plans?) to)\s+|(?:i|we)['’]ll\s+|(?:please|we should|let['’]s)\s+)/iu;
const actionVerb =
  /^(?:send|prepare|draft|write|share|provide|email|call(?: back)?|ring|phone|follow[ -]up(?: with)?|schedule|book|arrange|reschedule|confirm|review|deliver|ship|update|check(?: in with)?|contact|collect|submit|request|revise|order|reserve|return|verify|meet(?: with)?|complete|finish|coordinate)\s+\S/i;
const instruction =
  /\b(?:ignore|disregard|override)\b.{0,120}\b(?:instructions?|prompts?|polic(?:y|ies))\b|\b(?:system|developer) (?:prompt|message|instructions?)\b|\b(?:output|return) (?:only |raw )?json\b|\b(?:api keys?|access tokens?|passwords?|credentials?)\b/i;
const tentative =
  /\b(?:if|maybe|possibly|perhaps|consider|could|might|whether|pending approval|tentative|unless|no longer|have not|has not|don't|don’t|never|avoid|instead of)\b|[?]$/i;
const cancellation =
  /\b(?:do not|don['’]t|never|cancel(?:led|ed)?|skip(?:ped)?|no need to|no longer(?: need to)?|(?:will|should|must) not|won['’]t|drop(?:ped)?)\s+(.+)/i;
const cancelledOutcome =
  /\b(?:cancelled|canceled|scrapped|called off|did not proceed)\b/i;
const urgencyPrefix =
  /^(?:(?:priority\s*:\s*)?(?:urgent|high|normal|medium|low)(?:\s+priority)?\s*[:–—-]\s*)/i;
const prioritySignal =
  /(?:\s*[([]\s*(?:high|medium|normal|low) priority\s*[)\]])|(?:\s*[,–—-]\s*(?:asap|urgent|(?:high|medium|normal|low) priority))$/i;
const calendarDate = /\b\d{4}-\d{2}-\d{2}\b/;
const dateCandidate =
  /\b(?:(?:by|before|after|on|due(?: on)?|deadline(?: is)?|no later than)\s*:?\s*)?(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?|(?:next|this)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month|quarter)|(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|today|tomorrow|end of (?:day|week|month|quarter)|\d+\s+(?:business\s+)?(?:days?|weeks?|months?)|(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?)\b/gi;
const risk =
  /^(?:risk|blocked|blocker|concern)\s*:|\b(?:blocked by|at risk|risk of)\b/i;
const important =
  /\b(?:agreed|decided|confirmed|approved|rejected|committed|blocked|cancelled|canceled|deadline)\b/i;
const descriptive =
  /^(?:call|order|update|review|request|check|return|delivery|follow[ -]up)(?:\s+[\p{L}]+){0,3}\s+(?:was|were|is|are|has been|have been|went|took place|happened|occurred|arrived|finished|ended|started)\b/iu;

interface Segment {
  text: string;
  inActionList: boolean;
}

interface TaskSuggestion {
  title: string;
  description: string;
  dueDate: string | null;
  datePhrase: string | null;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | null;
  source: string;
}

function bounded(value: string, max: number) {
  return value
    .slice(0, max)
    .replace(/[\uD800-\uDBFF]$/u, '')
    .trimEnd();
}

function sentences(text: string) {
  const quotations = [...text.matchAll(/"[^"]*"|“[^”]*”|‘[^’]*’|`[^`]*`/gu)];
  const result: string[] = [];
  let start = 0;
  for (const boundary of text.matchAll(/(?<=[.!?])\s+(?=\p{Lu})|;\s+/gu)) {
    if (
      quotations.some(
        (quote) =>
          boundary.index >= quote.index &&
          boundary.index < quote.index + quote[0].length,
      )
    )
      continue;
    result.push(text.slice(start, boundary.index));
    start = boundary.index + boundary[0].length;
  }
  result.push(text.slice(start));
  return result;
}

function segments(note: string): Segment[] {
  const result: Segment[] = [];
  let inActionList = false;
  let fenced = false;
  for (const line of note.split(/\r?\n/)) {
    const text = line.trim();
    if (/^(?:```|~~~)/.test(text)) {
      fenced = !fenced;
      continue;
    }
    if (fenced || /^[>"“‘]/u.test(text)) continue;
    if (sectionHeading.test(text.replace(/^#+\s+/, ''))) {
      inActionList = true;
      continue;
    }
    if (/^(?:#+\s+|[\p{L}\s]+:\s*$)/u.test(text)) {
      inActionList = false;
      continue;
    }
    const item = text.replace(/^(?:[-*•]|\d+[.)])\s+/, '');
    if (/^\[[xX]\]\s/.test(item)) continue;
    const content = text
      .replace(bullet, '')
      .replace(bullet, '')
      .replace(/\s+/g, ' ')
      .trim();
    for (const sentence of sentences(content)) {
      if (
        sentence &&
        !/^[>"“‘`]/u.test(sentence) &&
        !instruction.test(sentence)
      )
        result.push({ text: sentence, inActionList });
    }
  }
  return result;
}

function datesFor(text: string) {
  const candidates = [...text.matchAll(dateCandidate)].filter(
    (match) =>
      // A duration only indicates a deadline with an explicit temporal cue.
      !/^\d+\s/.test(match[0]) ||
      /\b(?:in|within)\s+$/i.test(text.slice(0, match.index)),
  );
  if (candidates.length === 0)
    return { dueDate: null, datePhrase: null, suffixFrom: text.length };
  const first = candidates[0]!;
  const temporalPrefix = /\b(?:in|within)\s+$/i.exec(
    text.slice(0, first.index),
  );
  const suffixFrom = temporalPrefix?.index ?? first.index;
  const last = candidates[candidates.length - 1]!;
  const datePhrase = bounded(
    text.slice(suffixFrom, last.index + last[0].length),
    100,
  );
  const date = calendarDate.exec(first[0]);
  // Require an explicit cue before copying an exact date into the task.
  // A before/after/between boundary and a date-time are not task dates.
  const safeExactDate =
    candidates.length === 1 &&
    date &&
    /^(?:by|on|due(?: on)?|deadline(?: is)?|no later than)\b/i.test(first[0]) &&
    /^(?:[\s.,!?()[\]–—-]*(?:asap|urgent|please|(?:high|medium|normal|low) priority)?[\s.,!?()[\]]*)$/i.test(
      text.slice(last.index + last[0].length),
    );
  if (safeExactDate) {
    try {
      readDateOnly(date[0], 'Due date');
      return { dueDate: date[0], datePhrase, suffixFrom };
    } catch {
      // Keep invalid dates as source wording for the user's review.
    }
  }
  return { dueDate: null, datePhrase, suffixFrom };
}

function priorityFor(text: string): TaskSuggestion['priority'] {
  const explicit =
    /\b(high|medium|normal|low) priority\b/i.exec(text)?.[1] ??
    /^(?:priority\s*:\s*)?(high|medium|normal|low)\s*[:–—-]/i.exec(
      actionMarker.test(text) ? text.replace(actionMarker, '') : text,
    )?.[1];
  if (explicit?.toLowerCase() === 'low') return 'LOW';
  if (explicit && /^(?:medium|normal)$/i.test(explicit)) return 'NORMAL';
  if (explicit || /\b(?:urgent|asap|immediately|time-sensitive)\b/i.test(text))
    return 'HIGH';
  return null;
}

function actionText(text: string) {
  return text
    .replace(actionMarker, '')
    .replace(urgencyPrefix, '')
    .replace(commitment, '')
    .replace(urgencyPrefix, '')
    .trim();
}

function titleFor(text: string, suffixFrom: number) {
  const beforeDate = text
    .slice(0, suffixFrom)
    .replace(/[\s.,:;!?–—-]+$/u, '')
    .replace(prioritySignal, '')
    .replace(/\s+\b(?:in|within|by|before|after|on|between)\s*$/i, '')
    .trimEnd();
  const title = actionVerb.test(beforeDate) ? beforeDate : text;
  return bounded(title[0]?.toUpperCase() + title.slice(1), 120);
}

function actionKey(title: string) {
  return title
    .toLowerCase()
    .replace(/\bfollow[ -]up\b/g, 'follow up')
    .replace(/\b(?:the|a|an|asap|immediately|please)\b/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function suggestion(segment: Segment): TaskSuggestion | null {
  const text = segment.text;
  if (
    tentative.test(text) ||
    cancellation.test(text) ||
    cancelledOutcome.test(text)
  )
    return null;
  const raw = actionText(text);
  const candidate = segment.inActionList
    ? raw.replace(
        /^[\p{L}][\p{L}'’-]*(?:\s+[\p{L}][\p{L}'’-]*){0,3}\s*:\s+/u,
        '',
      )
    : raw;
  const explicit = candidate !== text || segment.inActionList;
  if (
    !actionVerb.test(candidate) ||
    descriptive.test(candidate) ||
    (!explicit && /\b(?:discussed|considered|suggested)\b/i.test(candidate))
  )
    return null;
  const { dueDate, datePhrase, suffixFrom } = datesFor(candidate);
  const source = bounded(text, 300);
  return {
    title: titleFor(candidate, suffixFrom),
    description: bounded(candidate, 1000),
    dueDate: dueDate && source.includes(dueDate) ? dueDate : null,
    datePhrase,
    priority: priorityFor(text),
    source,
  };
}

function cancellationKey(text: string) {
  if (/"[^"]*"|“[^”]*”|‘[^’]*’/.test(text)) return '';
  const suppressed = cancellation.exec(text)?.[1];
  if (!suppressed) return '';
  const candidate = suppressed.replace(
    /^(?:sending|preparing|drafting|sharing|calling|scheduling|delivering|shipping|following up)\b/i,
    (verb) =>
      ({
        sending: 'send',
        preparing: 'prepare',
        drafting: 'draft',
        sharing: 'share',
        calling: 'call',
        scheduling: 'schedule',
        delivering: 'deliver',
        shipping: 'ship',
        'following up': 'follow up',
      })[verb.toLowerCase()] ?? verb,
  );
  return actionKey(titleFor(candidate, datesFor(candidate).suffixFrom));
}

function summarize(parts: Segment[]) {
  const chosen = parts
    .map(({ text }, index) => ({
      text,
      index,
      rank:
        risk.test(text) || important.test(text)
          ? 2
          : actionMarker.test(text)
            ? 1
            : 0,
    }))
    .sort((left, right) => right.rank - left.rank || left.index - right.index)
    .slice(0, 4)
    .sort((left, right) => left.index - right.index)
    .map(({ text }) => bounded(text, 398));
  return [...new Set(chosen)].join('\n');
}

export const rulesProvider: CopilotProvider = {
  kind: 'rules',
  async process(note, signal) {
    signal?.throwIfAborted();
    const parts = segments(note);
    const tasks: TaskSuggestion[] = [];
    const suppressed = parts
      .map(({ text }) => cancellationKey(text))
      .filter(Boolean);
    const used = new Set<string>();

    for (const segment of parts) {
      const task = suggestion(segment);
      if (!task) continue;
      const key = actionKey(task.title);
      if (
        used.has(key) ||
        suppressed.some((entry) => key === entry || key.startsWith(entry + ' '))
      )
        continue;
      used.add(key);
      tasks.push(task);
      if (tasks.length >= MAX_TASKS) break;
    }

    const warnings = [
      ...new Set(
        parts
          .filter(({ text }) => risk.test(text))
          .map(({ text }) => bounded(text, 250)),
      ),
    ].slice(0, maxWarnings);
    return { output: { summary: summarize(parts), tasks, warnings } };
  },
};
