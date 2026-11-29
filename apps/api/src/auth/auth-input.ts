import { BadRequestException } from '@nestjs/common';

const emailPattern =
  /^[a-z0-9!#$%&'*+\/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+\/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const uuidPattern =
  /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const invalidText = /[\p{Cc}\p{Cs}]/u;

export function normalizeEmail(value: unknown): string {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (
    email.length > 254 ||
    email.indexOf('@') > 64 ||
    !emailPattern.test(email)
  ) {
    throw new BadRequestException('Enter a valid email address.');
  }
  return email;
}

function readBody(
  value: unknown,
  fields: readonly string[],
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('Send a JSON object.');
  }
  if (Object.keys(value).some((key) => !fields.includes(key))) {
    throw new BadRequestException('The request contains an unexpected field.');
  }
  return value as Record<string, unknown>;
}

function readPassword(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length > 256 ||
    /\p{Cs}/u.test(value)
  ) {
    throw new BadRequestException('Use a password with 12 to 128 characters.');
  }
  const characters = [...value].length;
  if (characters < 12 || characters > 128) {
    throw new BadRequestException('Use a password with 12 to 128 characters.');
  }
  return value;
}

function readName(value: unknown, label: string, maximum: number): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > maximum || invalidText.test(name)) {
    throw new BadRequestException(
      `${label} must be between 1 and ${maximum} characters.`,
    );
  }
  return name;
}

export function normalizeOrganizationName(value: unknown): string {
  return readName(value, 'Organization name', 120);
}

export function readLogin(value: unknown) {
  const body = readBody(value, ['email', 'password']);
  return {
    email: normalizeEmail(body.email),
    password: readPassword(body.password),
  };
}

export function readSignup(value: unknown) {
  const body = readBody(value, [
    'email',
    'password',
    'displayName',
    'organizationName',
  ]);
  return {
    email: normalizeEmail(body.email),
    password: readPassword(body.password),
    displayName: readName(body.displayName, 'Display name', 100),
    organizationName: normalizeOrganizationName(body.organizationName),
  };
}

export function readProfile(value: unknown) {
  const body = readBody(value, ['displayName']);
  return { displayName: readName(body.displayName, 'Display name', 100) };
}

export function readActiveOrganization(value: unknown): string {
  const { organizationId } = readBody(value, ['organizationId']);
  if (typeof organizationId !== 'string' || !uuidPattern.test(organizationId)) {
    throw new BadRequestException('Enter a valid organization ID.');
  }
  return organizationId.toLowerCase();
}
