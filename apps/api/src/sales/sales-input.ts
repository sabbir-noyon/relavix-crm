import { BadRequestException } from '@nestjs/common';

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const maxVersion = 2_147_483_647;

export function readSalesObject(
  value: unknown,
  fields: readonly string[],
  label = 'Request',
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException(`${label} must be an object.`);
  }
  if (Object.keys(value).some((key) => !fields.includes(key))) {
    throw new BadRequestException(`${label} contains an unexpected field.`);
  }
  return value as Record<string, unknown>;
}

export function readDateOnly(value: unknown, field: string): Date {
  if (
    typeof value === 'string' &&
    datePattern.test(value) &&
    !value.startsWith('0000-')
  ) {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (
      !Number.isNaN(date.valueOf()) &&
      date.toISOString().slice(0, 10) === value
    )
      return date;
  }
  throw new BadRequestException(
    `${field} must be a valid calendar date in YYYY-MM-DD format.`,
  );
}

export function readVersion(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > maxVersion
  ) {
    throw new BadRequestException('Version must be a positive integer.');
  }
  return value;
}

export function readArchiveVersion(value: unknown): number {
  const { version } = readSalesObject(value, ['version'], 'Archive query');
  return readVersion(
    typeof version === 'string' && /^[1-9]\d{0,9}$/.test(version)
      ? Number(version)
      : undefined,
  );
}

export function readRestoreVersion(value: unknown): number {
  return readVersion(
    readSalesObject(value, ['version'], 'Restore data').version,
  );
}
