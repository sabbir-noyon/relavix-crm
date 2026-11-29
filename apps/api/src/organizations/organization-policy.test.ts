import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ForbiddenException } from '@nestjs/common';
import type { MembershipRole } from '../generated/prisma/enums.js';
import {
  requireManager,
  requireOwner,
  requireRoleManagement,
} from './organization-policy.js';

const roles: MembershipRole[] = ['OWNER', 'ADMIN', 'MEMBER'];

test('organization owner access is reserved for the owner', () => {
  assert.doesNotThrow(() => requireOwner('OWNER'));
  assert.throws(() => requireOwner('ADMIN'), ForbiddenException);
  assert.throws(() => requireOwner('MEMBER'), ForbiddenException);
});

test('organization roster access is available to owners and admins', () => {
  assert.doesNotThrow(() => requireManager('OWNER'));
  assert.doesNotThrow(() => requireManager('ADMIN'));
  assert.throws(() => requireManager('MEMBER'), ForbiddenException);
});

test('owners manage admins and members but cannot directly manage ownership', () => {
  assert.doesNotThrow(() => requireRoleManagement('OWNER', 'ADMIN'));
  assert.doesNotThrow(() => requireRoleManagement('OWNER', 'MEMBER'));
  assert.throws(
    () => requireRoleManagement('OWNER', 'OWNER'),
    ForbiddenException,
  );
});

test('admins can only manage member roles', () => {
  assert.doesNotThrow(() => requireRoleManagement('ADMIN', 'MEMBER'));
  assert.throws(
    () => requireRoleManagement('ADMIN', 'ADMIN'),
    ForbiddenException,
  );
  assert.throws(
    () => requireRoleManagement('ADMIN', 'OWNER'),
    ForbiddenException,
  );
});

test('members cannot manage any role', () => {
  for (const role of roles) {
    assert.throws(
      () => requireRoleManagement('MEMBER', role),
      ForbiddenException,
    );
  }
});
