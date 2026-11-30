import { applyDecorators } from '@nestjs/common';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import {
  relatedFields,
  taskPriorities,
  taskStatuses,
  type WorkKind,
} from './work-input.js';
import { workPageSize } from './work-records.js';

const uuid = { type: 'string', format: 'uuid' } as const;
const timestamp = { type: 'string', format: 'date-time' } as const;
const archivedAt = { ...timestamp, nullable: true };
const date = { type: 'string', format: 'date' } as const;
const version = { type: 'integer', minimum: 1, format: 'int32' } as const;
const title = { type: 'string', minLength: 1, maxLength: 160 } as const;
const status = {
  type: 'string' as const,
  enum: [...taskStatuses],
  default: 'OPEN',
};
const priority = {
  type: 'string' as const,
  enum: [...taskPriorities],
  default: 'NORMAL',
};

function writableProperties(kind: WorkKind) {
  const related = Object.fromEntries(
    relatedFields.map((field) => [field, { ...uuid, nullable: true }]),
  );
  return {
    ...related,
    title,
    assigneeId: {
      ...uuid,
      nullable: true,
      description: 'Organization membership ID.',
    },
    ...(kind === 'tasks'
      ? {
          description: {
            type: 'string' as const,
            maxLength: 4000,
            nullable: true,
          },
          status,
          priority,
          dueDate: { ...date, nullable: true },
        }
      : { body: { type: 'string' as const, minLength: 1, maxLength: 10000 } }),
  };
}

function relatedSummary(name: 'title' | 'name') {
  return {
    type: 'object' as const,
    nullable: true,
    required: ['id', name, 'archivedAt'],
    properties: { id: uuid, [name]: title, archivedAt },
  };
}

function recordSchema(kind: WorkKind) {
  const properties = {
    ...writableProperties(kind),
    id: uuid,
    organizationId: uuid,
    version,
    archivedAt,
    createdAt: timestamp,
    updatedAt: timestamp,
    lead: relatedSummary('name'),
    contact: relatedSummary('name'),
    company: relatedSummary('name'),
    deal: relatedSummary('title'),
    ...(kind === 'notes' && {
      authorId: uuid,
      author: {
        type: 'object' as const,
        required: ['id', 'displayName'],
        properties: { id: uuid, displayName: { type: 'string' as const } },
      },
    }),
  };
  return {
    type: 'object' as const,
    required: Object.keys(properties),
    properties,
  };
}

export function ApiWorkList(kind: WorkKind): MethodDecorator {
  return applyDecorators(
    ApiQuery({
      name: 'q',
      required: false,
      schema: { type: 'string', maxLength: 120 },
    }),
    ApiQuery({
      name: 'archived',
      required: false,
      description: 'Return only archived records when true.',
      schema: { type: 'boolean', default: false },
    }),
    ApiQuery({
      name: 'after',
      required: false,
      schema: uuid,
      description: 'Last returned record ID with the same filters.',
    }),
    ApiQuery({ name: 'assigneeId', required: false, schema: uuid }),
    ...(kind === 'tasks'
      ? [
          ApiQuery({
            name: 'status',
            required: false,
            enum: [...taskStatuses],
          }),
          ApiQuery({
            name: 'priority',
            required: false,
            enum: [...taskPriorities],
          }),
          ApiQuery({
            name: 'dueBefore',
            required: false,
            schema: date,
            description: 'Exclusive calendar date cutoff.',
          }),
        ]
      : relatedFields.map((field) =>
          ApiQuery({ name: field, required: false, schema: uuid }),
        )),
    ApiOkResponse({
      schema: {
        type: 'array',
        maxItems: workPageSize,
        items: recordSchema(kind),
      },
    }),
  );
}

export function ApiWorkRecord(kind: WorkKind): MethodDecorator {
  return applyDecorators(
    ApiParam({ name: 'id', schema: uuid }),
    ApiOkResponse({ schema: recordSchema(kind) }),
  );
}

export function ApiWorkWrite(
  kind: WorkKind,
  mode: 'create' | 'update',
): MethodDecorator {
  const creating = mode === 'create';
  const body = ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      description: 'At most one relation ID may be set.',
      required: creating
        ? kind === 'tasks'
          ? ['title']
          : ['title', 'body']
        : ['version'],
      ...(!creating && { minProperties: 2 }),
      properties: {
        ...writableProperties(kind),
        ...(!creating && { version }),
      },
    },
  });
  return creating
    ? applyDecorators(body, ApiCreatedResponse({ schema: recordSchema(kind) }))
    : applyDecorators(body, ApiWorkRecord(kind));
}

export function ApiWorkArchive(): MethodDecorator {
  return applyDecorators(
    ApiParam({ name: 'id', schema: uuid }),
    ApiQuery({ name: 'version', required: true, schema: version }),
    ApiNoContentResponse(),
  );
}

export function ApiWorkRestore(kind: WorkKind): MethodDecorator {
  return applyDecorators(
    ApiBody({
      schema: {
        type: 'object',
        required: ['version'],
        additionalProperties: false,
        properties: { version },
      },
    }),
    ApiWorkRecord(kind),
  );
}
