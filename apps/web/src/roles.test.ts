import { expect, test } from 'vitest';
import { canManageInvitation, canManageTeam, memberActions } from './roles';

test('allows the owner to manage and transfer ownership to eligible teammates', () => {
  for (const role of ['ADMIN', 'MEMBER'] as const) {
    expect(memberActions('OWNER', role, false)).toEqual({
      changeRole: true,
      transferOwnership: true,
      remove: true,
    });
  }
  expect(memberActions('OWNER', 'OWNER', true)).toEqual({
    changeRole: false,
    transferOwnership: false,
    remove: false,
  });
});

test('limits admins to removing other members and managing Member invitations', () => {
  expect(memberActions('ADMIN', 'MEMBER', false)).toEqual({
    changeRole: false,
    transferOwnership: false,
    remove: true,
  });
  expect(memberActions('ADMIN', 'ADMIN', false).remove).toBe(false);
  expect(canManageInvitation('ADMIN', 'ADMIN')).toBe(false);
  expect(canManageInvitation('ADMIN', 'MEMBER')).toBe(true);
});

test('hides management controls from members', () => {
  expect(canManageTeam('MEMBER')).toBe(false);
  expect(canManageInvitation('MEMBER', 'MEMBER')).toBe(false);
  expect(memberActions('MEMBER', 'MEMBER', false).remove).toBe(false);
});
