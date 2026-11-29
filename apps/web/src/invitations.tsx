import { type FormEvent, useState } from 'react';
import { ApiError } from './api';
import { invitationLink } from './invitation-link';
import {
  OrganizationPageError,
  OrganizationPagination,
  useOrganizationPage,
} from './organization-page';
import {
  type OrganizationScope,
  useOrganizationRequest,
} from './organization-scope';
import {
  type Invitation,
  createInvitation,
  readInvitations,
  revokeInvitation,
} from './organizations-api';
import { canManageInvitation, canManageTeam } from './roles';
import { roleLabels } from './session-api';

function invitationStatus(invitation: Invitation) {
  if (invitation.acceptedAt) return 'Accepted';
  if (invitation.revokedAt) return 'Revoked';
  if (Date.parse(invitation.expiresAt) <= Date.now()) return 'Expired';
  return 'Pending';
}

function InvitationManager({ scope }: { scope: OrganizationScope }) {
  const request = useOrganizationRequest();
  const invitations = useOrganizationPage(
    scope,
    'invitations',
    readInvitations,
  );
  const { organizationId, role } = scope.membership;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [created, setCreated] = useState<{ id: string; link: string } | null>(
    null,
  );

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get('email') ?? '').trim();
    const inviteRole = data.get('role');
    if (
      (inviteRole !== 'MEMBER' && inviteRole !== 'ADMIN') ||
      !canManageInvitation(role, inviteRole)
    ) {
      return;
    }

    setBusy(true);
    setMessage('');
    setError('');
    setCreated(null);
    try {
      const invitation = await request(() =>
        createInvitation(organizationId, { email, role: inviteRole }),
      );
      setCreated({
        id: invitation.id,
        link: invitationLink(window.location.origin, invitation.token),
      });
      setMessage('Invitation created. Share the link with the invited person.');
      form.reset();
      await invitations.restart();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) {
        setError(
          'That address already belongs to a member or has a pending invitation.',
        );
      } else {
        setError(
          'Could not create the invitation. Check the address and try again.',
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function revoke(invitationId: string) {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await request(() => revokeInvitation(organizationId, invitationId));
      setCreated((previous) =>
        previous?.id === invitationId ? null : previous,
      );
      setMessage('Invitation revoked.');
    } catch {
      setError(
        'Could not revoke the invitation. Check its current status and try again.',
      );
    } finally {
      await invitations.refetch();
      setBusy(false);
    }
  }

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setMessage('Invitation link copied.');
    } catch {
      setMessage('Select and copy the link from the field.');
    }
  }

  const pages = (
    <OrganizationPagination
      list={invitations}
      label="Invitation pages"
      disabled={busy}
    />
  );

  if (invitations.isError) {
    return (
      <>
        <OrganizationPageError
          list={invitations}
          message="Could not load invitations."
        />
        {pages}
      </>
    );
  }

  return (
    <>
      <div className="panel">
        <form className="form-grid" onSubmit={(event) => void create(event)}>
          <label>
            Invitee email address
            <input type="email" name="email" required />
          </label>
          <label>
            Invitation role
            <select name="role" defaultValue="MEMBER">
              <option value="MEMBER">Member</option>
              {role === 'OWNER' && <option value="ADMIN">Admin</option>}
            </select>
          </label>
          <button type="submit" disabled={busy || !invitations.data}>
            Create invitation
          </button>
        </form>
        {created && (
          <div className="form-grid invitation-link">
            <label>
              Invitation link
              <input
                value={created.link}
                readOnly
                onFocus={(event) => event.currentTarget.select()}
              />
            </label>
            <button type="button" onClick={() => void copyLink(created.link)}>
              Copy invitation link
            </button>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        <p role="status">{message}</p>
      </div>
      {!invitations.data ? (
        <p role="status">Loading invitations…</p>
      ) : invitations.data.length === 0 ? (
        <p>
          {invitations.pageNumber === 1
            ? 'No invitations have been created.'
            : 'No more invitations.'}
        </p>
      ) : (
        <ul className="record-list">
          {invitations.data.map((invitation) => {
            const status = invitationStatus(invitation);
            return (
              <li className="panel" key={invitation.id}>
                <h2>{invitation.email}</h2>
                <p>
                  {roleLabels[invitation.role]} · {status}
                </p>
                <p>
                  Expires{' '}
                  <time dateTime={invitation.expiresAt}>
                    {new Date(invitation.expiresAt).toLocaleString()}
                  </time>
                </p>
                {status === 'Pending' &&
                  canManageInvitation(role, invitation.role) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void revoke(invitation.id)}
                    >
                      Revoke invitation
                    </button>
                  )}
              </li>
            );
          })}
        </ul>
      )}
      {pages}
    </>
  );
}

export function InvitationsPage({ scope }: { scope: OrganizationScope }) {
  return (
    <>
      <h1>Invitations</h1>
      {canManageTeam(scope.membership.role) ? (
        <InvitationManager scope={scope} />
      ) : (
        <div className="panel">
          <p>Owners and admins can manage invitations.</p>
        </div>
      )}
    </>
  );
}
