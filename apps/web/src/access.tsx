import { Fragment, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router';
import { AccountForm, type AccountMode } from './account';
import { useSession } from './session';

export function SessionPending() {
  const { unavailable, recheckSession } = useSession();

  return (
    <>
      <h1>Account access</h1>
      <div className="panel">
        {unavailable ? (
          <>
            <p role="alert">Could not check your session.</p>
            <button type="button" onClick={() => void recheckSession()}>
              Try again
            </button>
          </>
        ) : (
          <p role="status">Checking your session…</p>
        )}
      </div>
    </>
  );
}

export function RequireSession({ children }: { children: ReactNode }) {
  const { session } = useSession();
  if (session === undefined) return <SessionPending />;
  if (!session) return <Navigate replace to="/login" />;

  return <Fragment key={session.user.id}>{children}</Fragment>;
}

export function AccountPage({ mode }: { mode: AccountMode }) {
  const { session } = useSession();
  if (session === undefined) return <SessionPending />;
  if (session) return <Navigate replace to="/" />;

  const signingUp = mode === 'signup';
  return (
    <>
      <h1>{signingUp ? 'Create account' : 'Sign in'}</h1>
      <div className="panel">
        <AccountForm key={mode} mode={mode} />
        <div className="alternate-action">
          {signingUp ? (
            <Link to="/login">Sign in to an existing account</Link>
          ) : (
            <Link to="/signup">Create an account</Link>
          )}
        </div>
      </div>
    </>
  );
}
