import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent } from 'react';
import { ApiError } from './api';
import {
  type OrganizationScope,
  RetryPanel,
  organizationKey,
  useOrganizationRequest,
  useOrganizationResource,
} from './organization-scope';
import { readOrganization, updateOrganization } from './organizations-api';
import { useSession } from './session';
import { roleLabels } from './session-api';

export function OrganizationSettings({ scope }: { scope: OrganizationScope }) {
  const queryClient = useQueryClient();
  const { recheckSession } = useSession();
  const request = useOrganizationRequest();
  const organization = useOrganizationResource(
    scope,
    'details',
    readOrganization,
  );
  const save = useMutation({
    mutationFn: (name: string) =>
      request(() => updateOrganization(scope.membership.organizationId, name)),
    networkMode: 'always',
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: organizationKey(scope, 'details'),
        }),
        recheckSession(),
      ]),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(
      String(new FormData(event.currentTarget).get('name') ?? '').trim(),
    );
  }

  return (
    <>
      <h1>Organization settings</h1>
      {organization.isError ? (
        <RetryPanel
          message="Could not open these settings."
          retry={() => void organization.refetch()}
        />
      ) : organization.data ? (
        <div className="panel">
          <dl>
            <dt>Organization name</dt>
            <dd>{organization.data.name}</dd>
            <dt>Your role</dt>
            <dd>{roleLabels[organization.data.role]}</dd>
          </dl>
          {scope.membership.role === 'OWNER' &&
            organization.data.role === 'OWNER' && (
              <form className="form-grid" onSubmit={submit}>
                <label>
                  New organization name
                  <input
                    name="name"
                    required
                    defaultValue={organization.data.name}
                  />
                </label>
                {save.isError && (
                  <p role="alert">
                    {save.error instanceof ApiError && save.error.status === 400
                      ? 'Use an organization name between 1 and 120 characters.'
                      : 'Could not save organization settings.'}
                  </p>
                )}
                <p role="status">
                  {save.isSuccess ? 'Organization settings saved.' : ''}
                </p>
                <button type="submit" disabled={save.isPending}>
                  Save settings
                </button>
              </form>
            )}
        </div>
      ) : (
        <div className="panel">
          <p role="status">Loading organization settings…</p>
        </div>
      )}
    </>
  );
}
