import { type FormEvent, useId, useState } from 'react';
import { ApiError } from './api';
import { PageHeader } from './design';
import { useSession } from './session';
import { signIn, signUp, updateProfile } from './session-api';

export type AccountMode = 'login' | 'signup';

function accountError(error: unknown, signingUp: boolean) {
  if (error instanceof ApiError) {
    if (error.status === 400)
      return 'Check the details you entered and try again.';
    if (error.status === 401)
      return 'The email address or password is incorrect.';
    if (error.status === 409)
      return 'Could not create the account with those details.';
    if (error.status === 503)
      return 'Account access is busy. Try again shortly.';
  }
  return signingUp ? 'Could not create your account.' : 'Could not sign in.';
}

export function AccountForm({ mode }: { mode: AccountMode }) {
  const { changeSession, changing } = useSession();
  const [error, setError] = useState('');
  const passwordHint = useId();
  const signingUp = mode === 'signup';
  const action = signingUp ? 'Create account' : 'Sign in';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    const passwordLength = [...password].length;
    if (signingUp && (passwordLength < 12 || passwordLength > 128)) {
      setError('Choose a password between 12 and 128 characters.');
      return;
    }
    setError('');

    try {
      if (signingUp) {
        await changeSession(() =>
          signUp({
            email,
            password,
            displayName: String(form.get('displayName') ?? '').trim(),
            organizationName: String(form.get('organizationName') ?? '').trim(),
          }),
        );
      } else {
        await changeSession(() => signIn({ email, password }));
      }
    } catch (failure) {
      setError(accountError(failure, signingUp));
    }
  }

  return (
    <form
      className="form-grid account-form"
      onSubmit={(event) => void submit(event)}
    >
      {signingUp && (
        <label>
          Display name
          <input name="displayName" autoComplete="name" required />
        </label>
      )}
      <label>
        Email address
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <div className="password-field">
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={signingUp ? 'new-password' : 'current-password'}
            aria-describedby={signingUp ? passwordHint : undefined}
            required
          />
        </label>
        {signingUp && (
          <small id={passwordHint}>Use 12 to 128 characters.</small>
        )}
      </div>
      {signingUp && (
        <label>
          Organization name
          <input name="organizationName" autoComplete="organization" required />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="ui-primary" disabled={changing}>
        {changing ? 'Please wait…' : action}
      </button>
    </form>
  );
}

export function ProfilePage() {
  const { session, changeSession, changing } = useSession();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  if (!session) return null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const displayName = String(
      new FormData(event.currentTarget).get('displayName') ?? '',
    ).trim();
    setError('');
    setMessage('');

    try {
      await changeSession(() => updateProfile(displayName));
      setMessage('Profile saved.');
    } catch (failure) {
      setError(
        failure instanceof ApiError && failure.status === 400
          ? 'Use a display name between 1 and 100 characters.'
          : 'Could not save your profile.',
      );
    }
  }

  return (
    <>
      <PageHeader
        title="Profile"
        description="Manage the name displayed to your teammates."
      />
      <div className="panel">
        <dl>
          <dt>Email address</dt>
          <dd>{session.user.email}</dd>
        </dl>
        <form className="form-grid" onSubmit={(event) => void submit(event)}>
          <label>
            Display name
            <input
              name="displayName"
              autoComplete="name"
              defaultValue={session.user.displayName}
              required
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <p role="status">{message}</p>
          <button type="submit" className="ui-primary" disabled={changing}>
            Save profile
          </button>
        </form>
      </div>
    </>
  );
}
