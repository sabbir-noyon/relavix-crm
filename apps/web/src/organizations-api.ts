import { apiRequest } from './api';
import { type Role } from './session-api';

export type Organization = { id: string; name: string; role: Role };
export type TeamMember = {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  role: Role;
};
export type ManagedRole = Exclude<Role, 'OWNER'>;
export type Invitation = {
  id: string;
  email: string;
  role: ManagedRole;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
};

type CreatedInvitation = { id: string; token: string; expiresAt: string };

export const organizationPageSize = 50;

function organizationPath(organizationId: string): `/${string}` {
  return `/organizations/${encodeURIComponent(organizationId)}`;
}

function cursorSuffix(after: string | null) {
  return after === null ? '' : `?${new URLSearchParams({ after })}`;
}

export function readOrganization(organizationId: string, signal: AbortSignal) {
  return apiRequest<Organization>(organizationPath(organizationId), { signal });
}

export function updateOrganization(organizationId: string, name: string) {
  return apiRequest<Organization>(organizationPath(organizationId), {
    method: 'PATCH',
    body: { name },
  });
}

export function readTeam(
  organizationId: string,
  after: string | null,
  signal: AbortSignal,
) {
  return apiRequest<TeamMember[]>(
    `${organizationPath(organizationId)}/members${cursorSuffix(after)}`,
    { signal },
  );
}

export function updateMemberRole(
  organizationId: string,
  memberId: string,
  role: ManagedRole,
) {
  return apiRequest<void>(
    `${organizationPath(organizationId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: 'PATCH',
      body: { role },
    },
  );
}

export function removeMember(organizationId: string, memberId: string) {
  return apiRequest<void>(
    `${organizationPath(organizationId)}/members/${encodeURIComponent(memberId)}`,
    { method: 'DELETE' },
  );
}

export function transferOwnership(
  organizationId: string,
  membershipId: string,
) {
  return apiRequest<void>(`${organizationPath(organizationId)}/ownership`, {
    method: 'POST',
    body: { membershipId },
  });
}

export function readInvitations(
  organizationId: string,
  after: string | null,
  signal: AbortSignal,
) {
  return apiRequest<Invitation[]>(
    `${organizationPath(organizationId)}/invitations${cursorSuffix(after)}`,
    { signal },
  );
}

export function createInvitation(
  organizationId: string,
  body: { email: string; role: ManagedRole },
) {
  return apiRequest<CreatedInvitation>(
    `${organizationPath(organizationId)}/invitations`,
    {
      method: 'POST',
      body,
    },
  );
}

export function revokeInvitation(organizationId: string, invitationId: string) {
  return apiRequest<void>(
    `${organizationPath(organizationId)}/invitations/${encodeURIComponent(invitationId)}`,
    { method: 'DELETE' },
  );
}

export function acceptInvitation(token: string) {
  return apiRequest<{ organizationId: string }>('/invitations/accept', {
    method: 'POST',
    body: { token },
  });
}
