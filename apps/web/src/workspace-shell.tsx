import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { AppearanceControl } from './appearance';
import { Brand, Icon, type IconName, RecordOverlay } from './design';
import { activeMembership } from './organization-scope';
import { OrganizationSwitcher } from './organization-switcher';
import { canManageTeam } from './roles';
import { useSession } from './session';
import { roleLabels, signOut } from './session-api';

type NavigationItem = {
  to: string;
  label: string;
  icon: IconName;
  manager?: boolean;
};

const groups: { label: string; items: readonly NavigationItem[] }[] = [
  {
    label: 'Workspace',
    items: [
      { to: '/', label: 'Overview', icon: 'overview' },
      { to: '/leads', label: 'Leads', icon: 'target' },
      { to: '/contacts', label: 'Contacts', icon: 'users' },
      { to: '/companies', label: 'Companies', icon: 'building' },
    ],
  },
  {
    label: 'Sales & work',
    items: [
      { to: '/deals', label: 'Deals', icon: 'deals' },
      { to: '/pipeline', label: 'Pipeline', icon: 'pipeline' },
      { to: '/tasks', label: 'Tasks', icon: 'tasks' },
      { to: '/notes', label: 'Notes', icon: 'notes' },
      { to: '/copilot', label: 'Copilot', icon: 'copilot' },
    ],
  },
  {
    label: 'Insights',
    items: [
      { to: '/reports', label: 'Reports', icon: 'chart' },
      { to: '/activity', label: 'Activity', icon: 'activity' },
      { to: '/audit', label: 'Audit log', icon: 'shield', manager: true },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/organization', label: 'Organization settings', icon: 'settings' },
      { to: '/team', label: 'Team', icon: 'users', manager: true },
      { to: '/invitations', label: 'Invitations', icon: 'mail', manager: true },
    ],
  },
];

const plainTitles: Record<string, string> = {
  '/login': 'Sign in',
  '/signup': 'Create account',
  '/invite': 'Organization invitation',
  '/profile': 'Profile',
  '/status': 'System status',
};

function WorkspaceNavigation({ onNavigate }: { onNavigate?: () => void }) {
  const { session } = useSession();
  const active = activeMembership(session);
  const manager = active && canManageTeam(active.role);
  return (
    <>
      <OrganizationSwitcher key={session?.user.id} />
      <nav className="workspace-navigation" aria-label="Main navigation">
        {groups.map(({ label, items }) => {
          const visible = items.filter(
            (item) => item.to === '/' || (active && (!item.manager || manager)),
          );
          return visible.length ? (
            <div className="workspace-nav-group" key={label}>
              <p>{label}</p>
              {visible.map(({ to, label: routeLabel, icon }) => (
                <NavLink key={to} to={to} end onClick={onNavigate}>
                  <Icon name={icon} />
                  {routeLabel}
                </NavLink>
              ))}
            </div>
          ) : null;
        })}
      </nav>
      <NavLink
        className="workspace-status-link"
        to="/status"
        onClick={onNavigate}
      >
        <Icon name="status" />
        System status
      </NavLink>
    </>
  );
}

function AccountMenu() {
  const { session, changeSession, changing } = useSession();
  const active = activeMembership(session);
  const [error, setError] = useState('');
  const details = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  if (!session) return null;

  const initials = session.user.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((name) => Array.from(name)[0])
    .join('')
    .toUpperCase();

  async function exit() {
    setError('');
    try {
      await changeSession(signOut);
    } catch {
      setError('Could not sign out. Try again.');
    }
  }

  return (
    <details
      className="account-menu"
      ref={details}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && details.current?.open) {
          details.current.open = false;
          trigger.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          event.currentTarget.open = false;
      }}
    >
      <summary ref={trigger} aria-label="Account menu">
        <span className="account-avatar" aria-hidden="true">
          {initials}
        </span>
        <span className="account-identity">
          <strong>{session.user.displayName}</strong>
          {active && <small>{roleLabels[active.role]}</small>}
        </span>
        <Icon name="chevron-down" size={13} />
      </summary>
      <div className="account-popover">
        <Link
          to="/profile"
          onClick={() => {
            if (details.current) details.current.open = false;
          }}
        >
          <Icon name="profile" /> Profile
        </Link>
        <button type="button" disabled={changing} onClick={() => void exit()}>
          <Icon name="logout" /> Sign out
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    </details>
  );
}

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const active = activeMembership(session);
  const { pathname, key: locationKey } = useLocation();
  const main = useRef<HTMLElement>(null);
  const lastPath = useRef(pathname);
  const title =
    groups.flatMap(({ items }) => items).find(({ to }) => to === pathname)
      ?.label ??
    plainTitles[pathname] ??
    'Page not found';

  useEffect(() => {
    document.title = `${title} · Relavix CRM`;
    if (lastPath.current !== pathname) {
      main.current?.focus();
      lastPath.current = pathname;
    }
  }, [pathname, title]);

  return (
    <div className={session ? 'workspace-shell' : 'public-shell'}>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          main.current?.focus();
        }}
      >
        Skip to main content
      </a>
      {session && (
        <aside className="workspace-sidebar">
          <Link className="brand-link" to="/">
            <Brand />
          </Link>
          <WorkspaceNavigation />
        </aside>
      )}
      <div className="workspace-main">
        <header className="workspace-topbar">
          {session ? (
            <>
              <MobileNavigation
                key={JSON.stringify([
                  locationKey,
                  session.user.id,
                  active?.membershipId,
                  active?.role,
                ])}
              />
              <div className="workspace-crumb">
                <span>{active?.organizationName ?? 'Workspace'}</span>
                <Icon name="chevron-right" size={13} />
                <strong>{title}</strong>
              </div>
            </>
          ) : (
            <Link className="brand-link" to="/">
              <Brand />
            </Link>
          )}
          <div className="workspace-top-actions">
            {!session && (
              <Link className="public-status-link" to="/status">
                System status
              </Link>
            )}
            <AppearanceControl />
            {session && <AccountMenu key={session.user.id} />}
          </div>
        </header>
        <main id="main-content" className="content" ref={main} tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}

function MobileNavigation() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const wide = window.matchMedia('(min-width: 801px)');
    const closeWide = (event: MediaQueryListEvent) => {
      if (event.matches) setOpen(false);
    };
    wide.addEventListener('change', closeWide);
    return () => wide.removeEventListener('change', closeWide);
  }, []);

  return (
    <>
      <button
        type="button"
        className="workspace-menu ui-icon-button"
        aria-label="Open navigation"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Icon name="menu" />
      </button>
      {open && (
        <RecordOverlay title="Workspace" onClose={() => setOpen(false)}>
          <div className="mobile-workspace-navigation">
            <WorkspaceNavigation onNavigate={() => setOpen(false)} />
          </div>
        </RecordOverlay>
      )}
    </>
  );
}
