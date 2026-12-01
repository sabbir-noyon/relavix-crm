import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiUnauthorizedResponse,
  type SchemaObject,
} from '@nestjs/swagger';
import { auditEntityTypes } from './audit-events.js';
import {
  activityActions,
  activityTypes,
  historyDefaultLimit,
  historyMaxLimit,
} from './history-input.js';

const uuid = { type: 'string', format: 'uuid' } as const;
const date = { type: 'string', format: 'date' } as const;
const cursor = { type: 'string', minLength: 38, maxLength: 38 } as const;
const role = {
  type: 'string',
  enum: ['OWNER', 'ADMIN', 'MEMBER'],
  nullable: true,
} satisfies SchemaObject;
const recordType = {
  type: 'string',
  enum: [...activityTypes],
} satisfies SchemaObject;
const stage = {
  type: 'object',
  nullable: true,
  required: ['id', 'name'],
  properties: { id: uuid, name: { type: 'string' } },
} satisfies SchemaObject;
const common = {
  id: uuid,
  entityId: uuid,
  createdAt: { type: 'string', format: 'date-time' },
  actor: {
    type: 'object',
    required: ['id', 'displayName'],
    properties: { id: uuid, displayName: { type: 'string' } },
  },
} satisfies Record<string, SchemaObject>;

function historyPageSchema(
  properties: Record<string, SchemaObject>,
): SchemaObject {
  return {
    type: 'object',
    required: ['items', 'nextCursor'],
    properties: {
      items: {
        type: 'array',
        maxItems: historyMaxLimit,
        items: {
          type: 'object',
          required: Object.keys(properties),
          properties,
        },
      },
      nextCursor: { ...cursor, nullable: true },
    },
  };
}

function ApiHistoryPage() {
  return applyDecorators(
    ApiQuery({
      name: 'from',
      required: false,
      schema: date,
      description: 'Inclusive UTC date.',
    }),
    ApiQuery({
      name: 'to',
      required: false,
      schema: date,
      description: 'Exclusive UTC date.',
    }),
    ApiQuery({
      name: 'after',
      required: false,
      schema: cursor,
      description:
        'Opaque next cursor from a page of the same history and filters.',
    }),
    ApiQuery({
      name: 'limit',
      required: false,
      schema: {
        type: 'integer',
        minimum: 1,
        maximum: historyMaxLimit,
        default: historyDefaultLimit,
      },
    }),
    ApiBadRequestResponse({
      description: 'Invalid history filters or malformed cursor.',
    }),
    ApiUnauthorizedResponse({ description: 'An active session is required.' }),
    ApiNotFoundResponse({
      description:
        'Organization, record or cursor unavailable to this request.',
    }),
  );
}

export function ApiActivityHistory(): MethodDecorator {
  return applyDecorators(
    ApiOperation({
      summary: 'List business activity',
      description:
        'Newest first. Available to current members, with optional record and time filters. Retained activity includes archived records.',
    }),
    ApiHistoryPage(),
    ApiQuery({ name: 'entityType', required: false, schema: recordType }),
    ApiQuery({
      name: 'entityId',
      required: false,
      schema: uuid,
      description: 'Filter to this organization record. Requires entityType.',
    }),
    ApiOkResponse({
      schema: historyPageSchema({
        ...common,
        entityType: recordType,
        action: { type: 'string', enum: [...activityActions] },
        fromStage: stage,
        toStage: stage,
      }),
    }),
  );
}

export function ApiAuditHistory(): MethodDecorator {
  return applyDecorators(
    ApiOperation({
      summary: 'List administrative audit events',
      description:
        'Newest first. Requires a current owner or admin membership. Records contain only identifiers and structured change details.',
    }),
    ApiHistoryPage(),
    ApiForbiddenResponse({
      description: 'Organization owner or admin access is required.',
    }),
    ApiOkResponse({
      schema: historyPageSchema({
        ...common,
        entityType: {
          type: 'string',
          enum: [...new Set(Object.values(auditEntityTypes))],
        },
        action: { type: 'string', enum: Object.keys(auditEntityTypes) },
        previousRole: role,
        newRole: role,
        clearedAssignments: { type: 'integer', minimum: 0, nullable: true },
      }),
    }),
  );
}
