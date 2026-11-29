import { ApiError, apiRequest } from './api';

export type Role = 'OWNER' | 'ADMIN' | 'MEMBER';

export type Membership = {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  role: Role;
};

export type SessionView = {
  user: { id: string; email: string; displayName: string };
  memberships: Membership[];
  activeOrganizationId: string | null;
};

type Credentials = { email: string; password: string };
type AccountDetails = Credentials & {
  displayName: string;
  organizationName: string;
};

export async function readSession(
  signal?: AbortSignal,
): Promise<SessionView | null> {
  try {
    return await apiRequest<SessionView>(
      '/auth/session',
      signal ? { signal } : {},
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

export function signIn(body: Credentials) {
  return apiRequest<SessionView>('/auth/login', { method: 'POST', body });
}

export function signUp(body: AccountDetails) {
  return apiRequest<SessionView>('/auth/signup', { method: 'POST', body });
}

export async function signOut() {
  await apiRequest<void>('/auth/logout', { method: 'POST' });
  return null;
}

export function updateProfile(displayName: string) {
  return apiRequest<SessionView>('/auth/profile', {
    method: 'PATCH',
    body: { displayName },
  });
}

export function selectOrganization(organizationId: string) {
  return apiRequest<SessionView>('/auth/active-organization', {
    method: 'POST',
    body: { organizationId },
  });
}

export const roleLabels: Record<Role, string> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  MEMBER: 'Member',
};
