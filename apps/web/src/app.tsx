import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, NavLink, Route, Routes } from 'react-router';
import { AccountPage, RequireSession } from './access';
import { ProfilePage } from './account';
import { CompaniesPage, ContactsPage, LeadsPage } from './customer-records';
import { ActivityPage, AuditPage } from './history';
import { InviteAcceptance } from './invite-acceptance';
import { InvitationsPage } from './invitations';
import { OrganizationRoute, activeMembership } from './organization-scope';
import { OrganizationSettings } from './organization-settings';
import { OrganizationSwitcher } from './organization-switcher';
import { PipelinePage } from './pipeline-board';
import { getReadiness } from './readiness';
import { DashboardSummary, ReportsPage } from './reporting';
import { canManageTeam } from './roles';
import { DealsPage, NotesPage, TasksPage } from './sales-records';
import { useSession } from './session';
import { roleLabels, signOut } from './session-api';
import { TeamPage } from './team';

function SystemStatus() {
  const readiness = useQuery({
    queryKey: ['system-readiness'],
    queryFn: ({ signal }) => getReadiness(signal),
    networkMode: 'always',
    retry: false,
    refetchOnWindowFocus: false,
  });

  let message = 'Checking the system…';
  if (!readiness.isFetching) {
    if (readiness.isError) {
      message = 'Could not check the API.';
    } else if (readiness.data?.status === 'ok') {
      message = 'API and database are available.';
    } else if (readiness.data?.status === 'unavailable') {
      message = 'The API is responding, but the database is unavailable.';
    }
  }

  return (
    <>
      <h1>System status</h1>
      <div className="panel">
        <p role="status">{message}</p>
        <button
          type="button"
          disabled={readiness.isFetching}
          onClick={() => {
            void readiness.refetch();
          }}
        >
          Check again
        </button>
      </div>
    </>
  );
}

function Overview() {
  const { session } = useSession();
  const active = activeMembership(session);

  return (
    <>
      <h1>Overview</h1>
      <div className="panel">
        {active ? (
          <dl>
            <dt>Organization</dt>
            <dd>{active.organizationName}</dd>
            <dt>Your role</dt>
            <dd>{roleLabels[active.role]}</dd>
          </dl>
        ) : (
          <p>
            You have no active organization. Open an invitation link to join an
            organization.
          </p>
        )}
        <Link to="/status">View system status</Link>
      </div>
      {active && <OrganizationRoute page={DashboardSummary} />}
    </>
  );
}

function SignOutButton() {
  const { changeSession, changing } = useSession();
  const [error, setError] = useState('');

  async function exit() {
    setError('');
    try {
      await changeSession(signOut);
    } catch {
      setError('Could not sign out. Try again.');
    }
  }

  return (
    <div className="sign-out">
      <button type="button" disabled={changing} onClick={() => void exit()}>
        Sign out
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function App() {
  const { session } = useSession();
  const active = activeMembership(session);

  return (
    <>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
      >
        Skip to main content
      </a>
      <header className="site-header">
        <div className="header-inner">
          <strong className="product-name">Relavix CRM</strong>
          <nav aria-label="Main navigation">
            {session && (
              <>
                <NavLink to="/" end>
                  Overview
                </NavLink>
                {active && (
                  <>
                    <NavLink to="/leads">Leads</NavLink>
                    <NavLink to="/contacts">Contacts</NavLink>
                    <NavLink to="/companies">Companies</NavLink>
                    <NavLink to="/deals">Deals</NavLink>
                    <NavLink to="/pipeline">Pipeline</NavLink>
                    <NavLink to="/tasks">Tasks</NavLink>
                    <NavLink to="/notes">Notes</NavLink>
                    <NavLink to="/reports">Reports</NavLink>
                    <NavLink to="/activity">Activity</NavLink>
                    <NavLink to="/organization">Organization settings</NavLink>
                  </>
                )}
                {active && canManageTeam(active.role) && (
                  <>
                    <NavLink to="/team">Team</NavLink>
                    <NavLink to="/invitations">Invitations</NavLink>
                    <NavLink to="/audit">Audit log</NavLink>
                  </>
                )}
                <NavLink to="/profile">Profile</NavLink>
              </>
            )}
            <NavLink to="/status">System status</NavLink>
            {session === null && (
              <>
                <NavLink to="/login">Sign in</NavLink>
                <NavLink to="/signup">Create account</NavLink>
              </>
            )}
          </nav>
          {session && (
            <>
              <OrganizationSwitcher key={session.user.id} />
              <SignOutButton key={`signout-${session.user.id}`} />
            </>
          )}
        </div>
      </header>
      <main id="main-content" className="content" tabIndex={-1}>
        <Routes>
          <Route
            index
            element={
              <RequireSession>
                <Overview />
              </RequireSession>
            }
          />
          <Route path="login" element={<AccountPage mode="login" />} />
          <Route path="signup" element={<AccountPage mode="signup" />} />
          <Route
            path="profile"
            element={
              <RequireSession>
                <ProfilePage />
              </RequireSession>
            }
          />
          <Route path="status" element={<SystemStatus />} />
          <Route path="invite" element={<InviteAcceptance />} />
          <Route
            path="reports"
            element={
              <RequireSession>
                <OrganizationRoute page={ReportsPage} />
              </RequireSession>
            }
          />
          <Route
            path="activity"
            element={
              <RequireSession>
                <OrganizationRoute page={ActivityPage} />
              </RequireSession>
            }
          />
          <Route
            path="audit"
            element={
              <RequireSession>
                <OrganizationRoute page={AuditPage} />
              </RequireSession>
            }
          />
          <Route
            path="deals"
            element={
              <RequireSession>
                <OrganizationRoute page={DealsPage} />
              </RequireSession>
            }
          />
          <Route
            path="pipeline"
            element={
              <RequireSession>
                <OrganizationRoute page={PipelinePage} />
              </RequireSession>
            }
          />
          <Route
            path="tasks"
            element={
              <RequireSession>
                <OrganizationRoute page={TasksPage} />
              </RequireSession>
            }
          />
          <Route
            path="notes"
            element={
              <RequireSession>
                <OrganizationRoute page={NotesPage} />
              </RequireSession>
            }
          />
          <Route
            path="leads"
            element={
              <RequireSession>
                <OrganizationRoute page={LeadsPage} />
              </RequireSession>
            }
          />
          <Route
            path="contacts"
            element={
              <RequireSession>
                <OrganizationRoute page={ContactsPage} />
              </RequireSession>
            }
          />
          <Route
            path="companies"
            element={
              <RequireSession>
                <OrganizationRoute page={CompaniesPage} />
              </RequireSession>
            }
          />
          <Route
            path="organization"
            element={
              <RequireSession>
                <OrganizationRoute page={OrganizationSettings} />
              </RequireSession>
            }
          />
          <Route
            path="team"
            element={
              <RequireSession>
                <OrganizationRoute page={TeamPage} />
              </RequireSession>
            }
          />
          <Route
            path="invitations"
            element={
              <RequireSession>
                <OrganizationRoute page={InvitationsPage} />
              </RequireSession>
            }
          />
          <Route
            path="*"
            element={
              <>
                <h1>Page not found</h1>
                <div className="panel">
                  <Link to="/">Return to overview</Link>
                </div>
              </>
            }
          />
        </Routes>
      </main>
    </>
  );
}
