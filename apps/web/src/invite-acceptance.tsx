import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { SessionPending } from './access';
import { AccountForm, type AccountMode } from './account';
import { ApiError } from './api';
import { invitationToken } from './invitation-link';
import { acceptInvitation } from './organizations-api';
import { useSession } from './session';
import { readSession, selectOrganization } from './session-api';

function acceptanceError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 404) {
      return 'This invitation could not be accepted. Check the link and make sure you are using the invited email address.';
    }
    if (error.status === 409)
      return 'This account already belongs to the organization.';
    if (error.status === 401)
      return 'Sign in again before accepting the invitation.';
  }
  return 'Could not accept the invitation. Try again.';
}

export function InviteAcceptance() {
  const location = useLocation();
  const navigate = useNavigate();
  const { session, changeSession, changing, recheckSession } = useSession();
  const token = invitationToken(location.hash);
  const [mode, setMode] = useState<AccountMode>('login');
  const [outcome, setOutcome] = useState<'joined' | 'select-manually' | null>(
    null,
  );
  const [error, setError] = useState('');

  async function accept() {
    if (!token) return;
    setError('');
    let joined = false;
    try {
      await changeSession(async () => {
        const { organizationId } = await acceptInvitation(token);
        joined = true;
        if (
          window.location.pathname === location.pathname &&
          window.location.hash === location.hash
        ) {
          setOutcome('joined');
          void navigate({ pathname: location.pathname }, { replace: true });
        }
        try {
          return await selectOrganization(organizationId);
        } catch {
          setOutcome('select-manually');
          return readSession();
        }
      });
    } catch (failure) {
      if (joined) {
        setOutcome('select-manually');
        void recheckSession();
      } else {
        setError(acceptanceError(failure));
      }
    }
  }

  if (outcome && !token) {
    return (
      <>
        <h1>Invitation accepted</h1>
        <div className="panel">
          {outcome === 'select-manually' && (
            <p>
              Use the organization selector to open the organization you joined.
            </p>
          )}
          <Link to="/">Continue to overview</Link>
        </div>
      </>
    );
  }

  if (!token) {
    return (
      <>
        <h1>Organization invitation</h1>
        <div className="panel">
          <p>Open the complete invitation link shared with you.</p>
          <Link to="/">Return to overview</Link>
        </div>
      </>
    );
  }

  if (session === undefined) return <SessionPending />;

  return (
    <>
      <h1>Organization invitation</h1>
      <div className="panel">
        {session ? (
          <>
            <p>
              Signed in as <strong>{session.user.email}</strong>.
            </p>
            <p>Accept the invitation using the email address it was sent to.</p>
            {error && <p role="alert">{error}</p>}
            <button
              type="button"
              disabled={changing}
              onClick={() => void accept()}
            >
              Accept invitation
            </button>
          </>
        ) : (
          <>
            <p>Use the invited email address to continue.</p>
            <AccountForm key={mode} mode={mode} />
            <div className="alternate-action">
              <button
                type="button"
                disabled={changing}
                onClick={() => {
                  setError('');
                  setMode(mode === 'login' ? 'signup' : 'login');
                }}
              >
                {mode === 'login'
                  ? 'Create an account'
                  : 'Sign in to an existing account'}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
