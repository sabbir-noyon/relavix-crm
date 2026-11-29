import { BadRequestException } from '@nestjs/common';
import type { MembershipRole } from '../generated/prisma/enums.js';

export function parseRole(value: unknown): MembershipRole {
  if (value === 'OWNER' || value === 'ADMIN' || value === 'MEMBER') {
    return value;
  }
  throw new BadRequestException('Choose a valid organization role');
}
