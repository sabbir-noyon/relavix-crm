import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useLayoutEffect, useRef, useState } from 'react';
import { ApiError } from './api';
import { Icon, PageHeader } from './design';
import {
  type OrganizationScope,
  RetryPanel,
  organizationKey,
  useOrganizationResource,
} from './organization-scope';
import { readOrganization, updateOrganization } from './organizations-api';
import { useSession } from './session';
import { roleLabels } from './session-api';

export function OrganizationSettings({ scope }: { scope: OrganizationScope }) {
  const queryClient = useQueryClient();
  const { recheckSession } = useSession();
  const organization = useOrganizationResource(
    scope,
    'details',
    readOrganization,
  );
  const [status, setStatus] = useState<
    'idle' | 'pending' | 'saved' | 'invalid' | 'failed'
  >('idle');
  const active = useRef(false);
  const pending = useRef(false);

  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active.current || pending.current) return;
    const name = String(
      new FormData(event.currentTarget).get('name') ?? '',
    ).trim();
    pending.current = true;
    setStatus('pending');
    try {
      await updateOrganization(scope.membership.organizationId, name);
      if (!active.current) return;
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: organizationKey(scope, 'details'),
        }),
        recheckSession(),
      ]);
      if (active.current) setStatus('saved');
    } catch (error) {
      if (!active.current) return;
      if (error instanceof ApiError && [401, 403, 404].includes(error.status))
        void recheckSession();
      setStatus(
        error instanceof ApiError && error.status === 400
          ? 'invalid'
          : 'failed',
      );
    } finally {
      pending.current = false;
    }
  }

  return (
    <>
      <PageHeader title="Organization settings" />
      {organization.isError ? (
        <RetryPanel
          message="Could not open these settings."
          retry={() => void organization.refetch()}
        />
      ) : organization.data ? (
        <section className="insight-card insight-admin">
          <div className="insight-admin-header">
            <span className="insight-admin-icon">
              <Icon name="settings" />
            </span>
            <h2>Organization details</h2>
          </div>
          <dl className="insight-organization">
            <div>
              <dt>Organization name</dt>
              <dd>{organization.data.name}</dd>
            </div>
            <div>
              <dt>Your role</dt>
              <dd>{roleLabels[organization.data.role]}</dd>
            </div>
          </dl>
          {scope.membership.role === 'OWNER' &&
            organization.data.role === 'OWNER' && (
              <form
                className="form-grid"
                onSubmit={(event) => void submit(event)}
              >
                <label>
                  New organization name
                  <input
                    name="name"
                    required
                    defaultValue={organization.data.name}
                  />
                </label>
                {(status === 'invalid' || status === 'failed') && (
                  <p className="insight-feedback" role="alert">
                    {status === 'invalid'
                      ? 'Use an organization name between 1 and 120 characters.'
                      : 'Could not save organization settings.'}
                  </p>
                )}
                <p className="insight-feedback" role="status">
                  {status === 'saved' ? 'Organization settings saved.' : ''}
                </p>
                <button
                  className="ui-primary"
                  type="submit"
                  disabled={status === 'pending'}
                >
                  Save settings
                </button>
              </form>
            )}
        </section>
      ) : (
        <div className="ui-state" role="status">
          Loading organization settings…
        </div>
      )}
    </>
  );
}
