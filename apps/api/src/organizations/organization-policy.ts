import { ForbiddenException } from '@nestjs/common';
import type { MembershipRole } from '../generated/prisma/enums.js';

export function requireOwner(role: MembershipRole): void {
  if (role !== 'OWNER') {
    throw new ForbiddenException('Organization owner access is required');
  }
}

export function requireManager(role: MembershipRole): void {
  if (role !== 'OWNER' && role !== 'ADMIN') {
    throw new ForbiddenException('Organization manager access is required');
  }
}

export function requireRoleManagement(
  actor: MembershipRole,
  target: MembershipRole,
): void {
  if (
    (actor === 'OWNER' && target !== 'OWNER') ||
    (actor === 'ADMIN' && target === 'MEMBER')
  ) {
    return;
  }
  throw new ForbiddenException('You cannot manage this organization role');
}
