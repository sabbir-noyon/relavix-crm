import { useQuery } from '@tanstack/react-query';
import { type ComponentType } from 'react';
import { ApiError } from './api';
import { type CustomerKind } from './customer-api';
import { type SalesKind } from './sales-api';
import { useSession } from './session';
import { type Membership, type SessionView } from './session-api';

export type OrganizationScope = { userId: string; membership: Membership };
type Resource =
  | 'details'
  | 'team'
  | 'invitations'
  | 'customer-assignees'
  | 'company-picker'
  | 'sales-related-picker'
  | 'pipeline'
  | 'reports-overview'
  | 'report-assignees'
  | 'copilot'
  | `sales-record:${string}`
  | 'activity'
  | 'audit'
  | SalesKind
  | CustomerKind;

export function activeMembership(session: SessionView | null | undefined) {
  return session?.memberships.find(
    ({ organizationId }) => organizationId === session.activeOrganizationId,
  );
}

export function OrganizationRoute({
  page: Page,
}: {
  page: ComponentType<{ scope: OrganizationScope }>;
}) {
  const { session } = useSession();
  const membership = activeMembership(session);
  if (!session || !membership) {
    return (
      <>
        <h1>No active organization</h1>
        <div className="panel">
          <p>Choose an organization or open an invitation link to join one.</p>
        </div>
      </>
    );
  }

  return (
    <Page
      key={`${session.user.id}/${membership.organizationId}/${membership.membershipId}/${membership.role}`}
      scope={{ userId: session.user.id, membership }}
    />
  );
}

export function organizationKey(
  { userId, membership }: OrganizationScope,
  resource: Resource,
) {
  return [
    'organization',
    userId,
    membership.organizationId,
    membership.membershipId,
    membership.role,
    resource,
  ] as const;
}

export function useOrganizationRequest() {
  const { recheckSession } = useSession();

  return async function request<T>(operation: () => Promise<T>) {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
        void recheckSession();
      }
      throw error;
    }
  };
}

export function useOrganizationResource<T>(
  scope: OrganizationScope,
  resource: Resource,
  load: (organizationId: string, signal: AbortSignal) => Promise<T>,
) {
  const request = useOrganizationRequest();

  return useQuery({
    queryKey: organizationKey(scope, resource),
    queryFn: ({ signal }) =>
      request(() => load(scope.membership.organizationId, signal)),
    networkMode: 'always',
    retry: false,
  });
}

export function RetryPanel({
  message,
  retry,
  retryLabel = 'Try again',
}: {
  message: string;
  retry: () => void;
  retryLabel?: string;
}) {
  return (
    <div className="panel">
      <p role="alert">{message}</p>
      <button type="button" onClick={retry}>
        {retryLabel}
      </button>
    </div>
  );
}
