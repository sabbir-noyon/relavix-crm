import { BadRequestException } from '@nestjs/common';
import { leadStatuses, readCustomerId } from '../customers/customer-input.js';
import { stageKinds } from '../sales/deal-input.js';
import { readDateOnly, readSalesObject } from '../sales/sales-input.js';
import { taskStatuses } from '../work/work-input.js';

export interface ReportFilters {
  from: string | null;
  to: string | null;
  assigneeId: string | undefined;
  leadStatus: (typeof leadStatuses)[number] | undefined;
  dealStatus: (typeof stageKinds)[number] | undefined;
  taskStatus: (typeof taskStatuses)[number] | undefined;
}

function optionalDate(value: unknown, field: string): string | null {
  return value === undefined
    ? null
    : readDateOnly(value, field).toISOString().slice(0, 10);
}

function optionalStatus<T extends string>(
  value: unknown,
  options: readonly T[],
  field: string,
): T | undefined {
  if (value === undefined) return undefined;
  const status = options.find((option) => option === value);
  if (status === undefined) {
    throw new BadRequestException(`Choose a valid ${field}.`);
  }
  return status;
}

export function readReportFilters(value: unknown): ReportFilters {
  const filters = readSalesObject(
    value,
    ['from', 'to', 'assigneeId', 'leadStatus', 'dealStatus', 'taskStatus'],
    'Report filters',
  );
  const from = optionalDate(filters.from, 'From');
  const to = optionalDate(filters.to, 'To');
  if (from !== null && to !== null && from >= to) {
    throw new BadRequestException('From must be earlier than To.');
  }

  return {
    from,
    to,
    assigneeId:
      filters.assigneeId === undefined
        ? undefined
        : readCustomerId(filters.assigneeId, 'Assignee ID'),
    leadStatus: optionalStatus(filters.leadStatus, leadStatuses, 'lead status'),
    dealStatus: optionalStatus(filters.dealStatus, stageKinds, 'deal status'),
    taskStatus: optionalStatus(filters.taskStatus, taskStatuses, 'task status'),
  };
}
