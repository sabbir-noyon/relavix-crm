import { Fragment, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router';
import { AccountForm, type AccountMode } from './account';
import { Brand } from './design';
import { useSession } from './session';

export function SessionPending() {
  const { unavailable, recheckSession } = useSession();

  return (
    <AccessFrame title="Account access">
      {unavailable ? (
        <>
          <p role="alert">Could not check your session.</p>
          <button
            type="button"
            className="ui-secondary"
            onClick={() => void recheckSession()}
          >
            Try again
          </button>
        </>
      ) : (
        <p role="status">Checking your session…</p>
      )}
    </AccessFrame>
  );
}

export function AccessFrame({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="access-layout">
      <aside className="access-side">
        <Brand />
        <div>
          <h2>Your CRM workspace</h2>
          <p>
            Manage customers, deals and follow-up across your organizations.
          </p>
        </div>
      </aside>
      <section className="access-card">
        <h1>{title}</h1>
        {description && <p className="access-description">{description}</p>}
        {children}
      </section>
    </div>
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
    <AccessFrame
      title={signingUp ? 'Create account' : 'Sign in'}
      description={
        signingUp
          ? 'Set up your account and organization.'
          : 'Use your account email to open your workspace.'
      }
    >
      <AccountForm key={mode} mode={mode} />
      <div className="alternate-action">
        {signingUp ? (
          <Link to="/login">Sign in to an existing account</Link>
        ) : (
          <Link to="/signup">Create an account</Link>
        )}
      </div>
    </AccessFrame>
  );
}
