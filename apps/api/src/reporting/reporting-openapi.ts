import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiUnauthorizedResponse,
  type SchemaObject,
} from '@nestjs/swagger';
import { leadStatuses } from '../customers/customer-input.js';
import { currencies, stageKinds } from '../sales/deal-input.js';
import { taskStatuses } from '../work/work-input.js';

const date = { type: 'string', format: 'date' } as const;
const uuid = { type: 'string', format: 'uuid' } as const;
const count = { type: 'integer', minimum: 0 } as const;
const amount = { type: 'string', pattern: '^\\d+\\.\\d{2}$' } as const;
const archived = {
  ...count,
  description: 'Archived records matching the filters for this section.',
};

function object(properties: Record<string, SchemaObject>): SchemaObject {
  return { type: 'object', required: Object.keys(properties), properties };
}

const partyCounts = object({ active: count, archived });
const overview = object({
  period: object({
    from: { ...date, nullable: true },
    to: { ...date, nullable: true },
    asOf: { ...date, description: 'Current UTC calendar date.' },
    upcomingThrough: {
      ...date,
      description: 'Inclusive end of the upcoming window, asOf plus 7 days.',
    },
  }),
  leads: object({
    active: count,
    archived,
    byStatus: {
      type: 'array',
      items: object({
        status: { type: 'string', enum: [...leadStatuses] },
        count,
      }),
    },
  }),
  contacts: partyCounts,
  companies: partyCounts,
  deals: object({
    open: count,
    won: count,
    lost: count,
    archived,
    byStage: {
      type: 'array',
      description:
        'Persisted stages in pipeline order with active deal counts.',
      items: object({
        id: uuid,
        name: { type: 'string' },
        kind: { type: 'string', enum: [...stageKinds] },
        count,
      }),
    },
    byCurrency: {
      type: 'array',
      items: object({
        currency: { type: 'string', enum: [...currencies] },
        openValue: {
          ...amount,
          description: 'Sum of active open deal values.',
        },
        wonValue: { ...amount, description: 'Sum of active won deal values.' },
      }),
    },
  }),
  tasks: object({
    open: count,
    done: count,
    archived,
    overdue: { ...count, description: 'Active open tasks due before asOf.' },
    upcoming: {
      ...count,
      description:
        'Active open tasks due from asOf through upcomingThrough, inclusive.',
    },
    unscheduled: {
      ...count,
      description: 'Active open tasks without a due date.',
    },
  }),
});

export function ApiOverviewReport(): MethodDecorator {
  return applyDecorators(
    ApiOperation({
      summary: 'Get the organization reporting overview',
      description:
        'Available to current members. Returns a current-state snapshot of records created within the requested UTC dates. Archived records appear in separate counts. Status filters apply to their own section. Monetary totals use exact decimal strings by currency and represent deal values.',
    }),
    ApiQuery({
      name: 'from',
      required: false,
      schema: date,
      description: 'Inclusive UTC creation date.',
    }),
    ApiQuery({
      name: 'to',
      required: false,
      schema: date,
      description: 'Exclusive UTC creation date. Must be later than from.',
    }),
    ApiQuery({
      name: 'assigneeId',
      required: false,
      schema: uuid,
      description: 'Current organization membership ID.',
    }),
    ApiQuery({ name: 'leadStatus', required: false, enum: [...leadStatuses] }),
    ApiQuery({ name: 'dealStatus', required: false, enum: [...stageKinds] }),
    ApiQuery({ name: 'taskStatus', required: false, enum: [...taskStatuses] }),
    ApiOkResponse({ schema: overview }),
    ApiBadRequestResponse({ description: 'Invalid report filters.' }),
    ApiUnauthorizedResponse({ description: 'Session required.' }),
    ApiNotFoundResponse({ description: 'Organization or assignee not found.' }),
  );
}
