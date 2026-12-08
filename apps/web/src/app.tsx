import { useQuery } from '@tanstack/react-query';
import { Link, Route, Routes } from 'react-router';
import { AccountPage, RequireSession } from './access';
import { ProfilePage } from './account';
import { CopilotPage } from './copilot';
import { CompaniesPage, ContactsPage, LeadsPage } from './customer-records';
import { ActivityPage, AuditPage } from './history';
import { InviteAcceptance } from './invite-acceptance';
import { InvitationsPage } from './invitations';
import { OrganizationRoute, activeMembership } from './organization-scope';
import { OrganizationSettings } from './organization-settings';
import { PipelinePage } from './pipeline-board';
import { getReadiness } from './readiness';
import { DashboardSummary, ReportsPage } from './reporting';
import { DealsPage, NotesPage, TasksPage } from './sales-records';
import { useSession } from './session';
import { Icon, PageHeader } from './design';
import { WorkspaceShell } from './workspace-shell';
import './workspace.css';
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
      <PageHeader
        title="System status"
        description="Check application and database availability."
      />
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
      <PageHeader
        title="Overview"
        description={
          active
            ? 'Current sales and work across ' + active.organizationName + '.'
            : 'Your organization workspace.'
        }
        actions={
          active && (
            <Link className="ui-secondary" to="/reports">
              View reports <Icon name="chevron-right" />
            </Link>
          )
        }
      />
      {active ? (
        <OrganizationRoute page={DashboardSummary} />
      ) : (
        <section className="ui-empty">
          <h2>No active organization</h2>
          <p>Open an invitation link to join an organization.</p>
        </section>
      )}
    </>
  );
}

export function App() {
  return (
    <WorkspaceShell>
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
          path="copilot"
          element={
            <RequireSession>
              <OrganizationRoute page={CopilotPage} />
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
              <PageHeader title="Page not found" />
              <div className="panel">
                <Link to="/">Return to overview</Link>
              </div>
            </>
          }
        />
      </Routes>
    </WorkspaceShell>
  );
}
