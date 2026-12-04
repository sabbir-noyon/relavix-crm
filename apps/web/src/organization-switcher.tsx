import { useState } from 'react';
import { Icon } from './design';
import { useSession } from './session';
import { selectOrganization } from './session-api';

export function OrganizationSwitcher() {
  const { session, changeSession, changing, recheckSession } = useSession();
  const [error, setError] = useState('');
  if (!session?.memberships.length) return null;

  async function switchTo(organizationId: string) {
    setError('');
    try {
      await changeSession(() => selectOrganization(organizationId));
    } catch {
      setError(
        'Could not switch organizations. Check your access and try again.',
      );
      await recheckSession();
    }
  }

  return (
    <div className="organization-switcher">
      <label>
        <span className="switcher-icon" aria-hidden="true">
          <Icon name="building" />
        </span>
        <select
          aria-label="Organization"
          title={
            session.memberships.find(
              ({ organizationId }) =>
                organizationId === session.activeOrganizationId,
            )?.organizationName
          }
          value={session.activeOrganizationId ?? ''}
          disabled={changing}
          onChange={(event) => void switchTo(event.currentTarget.value)}
        >
          <option value="" disabled>
            Choose an organization
          </option>
          {session.memberships.map((membership) => (
            <option
              key={membership.organizationId}
              value={membership.organizationId}
            >
              {membership.organizationName}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
