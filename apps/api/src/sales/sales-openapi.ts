import { applyDecorators } from '@nestjs/common';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  type SchemaObject,
} from '@nestjs/swagger';
import { currencies, dealTextLimit, stageKinds } from './deal-input.js';
import { dealPageSize } from './deals.service.js';

const uuid = { type: 'string', format: 'uuid' } as const;
const date = { type: 'string', format: 'date', nullable: true } as const;
const timestamp = { type: 'string', format: 'date-time' } as const;
const version = { type: 'integer', minimum: 1, maximum: 2147483647 } as const;
const kind = { type: 'string', enum: [...stageKinds] } satisfies SchemaObject;
const stageProperties = {
  id: uuid,
  name: { type: 'string' },
  position: { type: 'integer', minimum: 1 },
  kind,
} satisfies Record<string, SchemaObject>;
const stage = {
  type: 'object',
  required: Object.keys(stageProperties),
  properties: stageProperties,
} as const;

const relatedRecord = {
  type: 'object',
  nullable: true,
  required: ['id', 'name', 'archivedAt'],
  properties: {
    id: uuid,
    name: { type: 'string' },
    archivedAt: { ...timestamp, nullable: true },
  },
} satisfies SchemaObject;

const writable = {
  title: { type: 'string', minLength: 1, maxLength: dealTextLimit },
  value: {
    type: 'string',
    pattern: '^\\d{1,12}(?:\\.\\d{1,2})?$',
    description: 'Nonnegative decimal text. JPY permits no fractional digits.',
  },
  currency: { type: 'string', enum: [...currencies] },
  assigneeId: {
    ...uuid,
    nullable: true,
    description: 'Organization membership ID.',
  },
  contactId: { ...uuid, nullable: true },
  companyId: { ...uuid, nullable: true },
  expectedCloseDate: date,
} satisfies Record<string, SchemaObject>;

const dealProperties = {
  ...writable,
  value: {
    ...writable.value,
    description:
      'Canonical decimal text with two fractional digits, or integer text for JPY.',
  },
  id: uuid,
  organizationId: uuid,
  stageId: uuid,
  stage,
  status: kind,
  contact: relatedRecord,
  company: relatedRecord,
  version,
  createdAt: timestamp,
  updatedAt: timestamp,
  archivedAt: { ...timestamp, nullable: true },
} satisfies Record<string, SchemaObject>;

const deal = {
  type: 'object',
  required: Object.keys(dealProperties),
  properties: dealProperties,
} satisfies SchemaObject;

export function ApiSalesPipeline(): MethodDecorator {
  return applyDecorators(
    ApiOperation({
      summary: 'Get the organization pipeline',
      description:
        'Initializes the default pipeline when this organization first opens sales.',
    }),
    ApiOkResponse({
      schema: {
        type: 'object',
        required: ['id', 'name', 'stages'],
        properties: {
          id: uuid,
          name: { type: 'string' },
          stages: { type: 'array', items: stage },
        },
      },
    }),
  );
}

export function ApiDealList(): MethodDecorator {
  return applyDecorators(
    ApiQuery({
      name: 'q',
      required: false,
      schema: { type: 'string', maxLength: dealTextLimit },
    }),
    ApiQuery({
      name: 'after',
      required: false,
      description: 'Last returned deal ID for these filters.',
      schema: uuid,
    }),
    ApiQuery({
      name: 'archived',
      required: false,
      description: 'Set to true to list archived deals.',
      schema: { type: 'boolean', default: false },
    }),
    ApiQuery({ name: 'stageId', required: false, schema: uuid }),
    ApiQuery({ name: 'status', required: false, schema: kind }),
    ApiQuery({ name: 'currency', required: false, schema: writable.currency }),
    ApiQuery({ name: 'assigneeId', required: false, schema: uuid }),
    ApiOkResponse({
      schema: { type: 'array', items: deal, maxItems: dealPageSize },
    }),
  );
}

export function ApiDealRecord(): MethodDecorator {
  return applyDecorators(
    ApiParam({ name: 'id', schema: uuid }),
    ApiOkResponse({ schema: deal }),
  );
}

export function ApiDealCreate(): MethodDecorator {
  return applyDecorators(
    ApiBody({
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'value', 'currency', 'stageId'],
        properties: { ...writable, stageId: uuid },
      },
    }),
    ApiCreatedResponse({ schema: deal }),
  );
}

export function ApiDealUpdate(): MethodDecorator {
  return applyDecorators(
    ApiBody({
      schema: {
        type: 'object',
        additionalProperties: false,
        minProperties: 2,
        required: ['version'],
        properties: { ...writable, version },
      },
    }),
    ApiDealRecord(),
  );
}

export function ApiDealArchive(): MethodDecorator {
  return applyDecorators(
    ApiParam({ name: 'id', schema: uuid }),
    ApiQuery({ name: 'version', required: true, schema: version }),
    ApiNoContentResponse(),
  );
}

export function ApiDealRestore(): MethodDecorator {
  return applyDecorators(
    ApiBody({
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['version'],
        properties: { version },
      },
    }),
    ApiDealRecord(),
  );
}

export function ApiDealMove(): MethodDecorator {
  return applyDecorators(
    ApiBody({
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['stageId', 'version'],
        properties: { stageId: uuid, version },
      },
    }),
    ApiDealRecord(),
  );
}
