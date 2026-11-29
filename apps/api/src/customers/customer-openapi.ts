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
  customerFields,
  fieldLimits,
  leadStatuses,
  type CustomerInput,
  type CustomerKind,
} from './customer-input.js';
import { customerPageSize } from './customer-records.js';

const uuid = { type: 'string', format: 'uuid' } as const;
const timestamp = { type: 'string', format: 'date-time' } as const;
const fields = {
  name: { type: 'string', minLength: 1, maxLength: fieldLimits.name },
  assigneeId: {
    ...uuid,
    nullable: true,
    description: 'Organization membership ID.',
  },
  companyId: { ...uuid, nullable: true },
  email: {
    type: 'string',
    format: 'email',
    nullable: true,
    maxLength: fieldLimits.email,
  },
  phone: { type: 'string', nullable: true, maxLength: fieldLimits.phone },
  website: {
    type: 'string',
    format: 'uri',
    nullable: true,
    maxLength: fieldLimits.website,
    description: 'HTTP or HTTPS URL without credentials.',
  },
  source: { type: 'string', nullable: true, maxLength: fieldLimits.source },
  notes: { type: 'string', nullable: true, maxLength: fieldLimits.notes },
  status: { type: 'string', enum: [...leadStatuses], default: 'NEW' },
} satisfies Record<
  keyof CustomerInput,
  { type: 'string' } & Record<string, unknown>
>;

function writableProperties(kind: CustomerKind) {
  return Object.fromEntries(
    customerFields[kind].map((field) => [field, fields[field]]),
  );
}

function recordSchema(kind: CustomerKind) {
  const properties = {
    ...writableProperties(kind),
    id: uuid,
    organizationId: uuid,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: { ...timestamp, nullable: true },
    ...(kind === 'companies'
      ? {}
      : {
          company: {
            type: 'object' as const,
            nullable: true,
            required: ['id', 'name', 'archivedAt'],
            properties: {
              id: uuid,
              name: fields.name,
              archivedAt: { ...timestamp, nullable: true },
            },
          },
        }),
  };
  return {
    type: 'object' as const,
    required: Object.keys(properties),
    properties,
  };
}

export function ApiCustomerList(kind: CustomerKind): MethodDecorator {
  return applyDecorators(
    ApiQuery({
      name: 'q',
      required: false,
      schema: { type: 'string', maxLength: fieldLimits.q },
    }),
    ApiQuery({
      name: 'archived',
      required: false,
      description: 'Set to true to list archived records.',
      schema: { type: 'boolean', default: false },
    }),
    ApiQuery({
      name: 'after',
      required: false,
      description: 'Last returned record ID for these filters.',
      schema: uuid,
    }),
    ...(kind === 'companies'
      ? []
      : [ApiQuery({ name: 'companyId', required: false, schema: uuid })]),
    ...(kind === 'leads'
      ? [ApiQuery({ name: 'status', required: false, enum: [...leadStatuses] })]
      : []),
    ApiOkResponse({
      schema: {
        type: 'array',
        maxItems: customerPageSize,
        items: recordSchema(kind),
      },
    }),
  );
}

export function ApiCustomerRecord(kind: CustomerKind): MethodDecorator {
  return applyDecorators(
    ApiParam({ name: 'id', schema: uuid }),
    ApiOkResponse({ schema: recordSchema(kind) }),
  );
}

export function ApiCustomerWrite(
  kind: CustomerKind,
  mode: 'create' | 'update',
): MethodDecorator {
  const body = ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      ...(mode === 'create' ? { required: ['name'] } : { minProperties: 1 }),
      properties: writableProperties(kind),
    },
  });
  return mode === 'create'
    ? applyDecorators(body, ApiCreatedResponse({ schema: recordSchema(kind) }))
    : applyDecorators(body, ApiCustomerRecord(kind));
}

export function ApiCustomerArchive(): MethodDecorator {
  return applyDecorators(
    ApiParam({ name: 'id', schema: uuid }),
    ApiNoContentResponse(),
  );
}

export function ApiCustomerAssignees(): MethodDecorator {
  return ApiOkResponse({
    schema: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'displayName'],
        properties: { id: uuid, displayName: { type: 'string' } },
      },
    },
  });
}
