import { useQuery } from '@tanstack/react-query';
import { Link, NavLink, Route, Routes } from 'react-router';
import { getReadiness } from './readiness';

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

export function App() {
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <header className="site-header">
        <div className="header-inner">
          <strong className="product-name">Relavix CRM</strong>
          <nav aria-label="Main navigation">
            <NavLink to="/" end>
              Overview
            </NavLink>
            <NavLink to="/status">System status</NavLink>
          </nav>
        </div>
      </header>
      <main id="main-content" className="content" tabIndex={-1}>
        <Routes>
          <Route
            index
            element={
              <>
                <h1>Overview</h1>
                <div className="panel">
                  <p>No CRM records are available.</p>
                  <Link to="/status">View system status</Link>
                </div>
              </>
            }
          />
          <Route path="status" element={<SystemStatus />} />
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
