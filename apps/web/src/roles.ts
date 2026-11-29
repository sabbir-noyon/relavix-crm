import { type Role } from './session-api';

export function canManageTeam(role: Role) {
  return role === 'OWNER' || role === 'ADMIN';
}

export function memberActions(
  actor: Role,
  target: Role,
  ownMembership: boolean,
) {
  const canManageTarget = !ownMembership && target !== 'OWNER';
  const isOwner = canManageTarget && actor === 'OWNER';
  return {
    changeRole: isOwner,
    transferOwnership: isOwner,
    remove:
      isOwner || (canManageTarget && actor === 'ADMIN' && target === 'MEMBER'),
  };
}

export function canManageInvitation(
  actor: Role,
  invitationRole: Exclude<Role, 'OWNER'>,
) {
  return (
    actor === 'OWNER' || (actor === 'ADMIN' && invitationRole === 'MEMBER')
  );
}
