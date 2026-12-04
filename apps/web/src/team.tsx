import { type FormEvent, useLayoutEffect, useRef, useState } from 'react';
import { ApiError } from './api';
import { Icon, PageHeader } from './design';
import {
  OrganizationPageError,
  OrganizationPagination,
  useOrganizationPage,
} from './organization-page';
import { type OrganizationScope } from './organization-scope';
import {
  type ManagedRole,
  type TeamMember,
  readTeam,
  removeMember,
  transferOwnership,
  updateMemberRole,
} from './organizations-api';
import { canManageTeam, memberActions } from './roles';
import { useSession } from './session';
import { roleLabels } from './session-api';

type Confirmation = { kind: 'remove' | 'transfer'; membershipId: string };
type Operation =
  Confirmation | { kind: 'role'; membershipId: string; role: ManagedRole };

function RoleForm({
  member,
  disabled,
  save,
}: {
  member: TeamMember;
  disabled: boolean;
  save: (role: ManagedRole) => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const role = new FormData(event.currentTarget).get('role');
    if (role === 'ADMIN' || role === 'MEMBER') {
      save(role);
    }
  }

  return (
    <form className="insight-action-form" onSubmit={submit}>
      <label>
        Role for {member.displayName}
        <select name="role" defaultValue={member.role} disabled={disabled}>
          <option value="MEMBER">Member</option>
          <option value="ADMIN">Admin</option>
        </select>
      </label>
      <button className="ui-secondary" type="submit" disabled={disabled}>
        Save role
      </button>
    </form>
  );
}

function TeamRoster({ scope }: { scope: OrganizationScope }) {
  const { recheckSession } = useSession();
  const roster = useOrganizationPage(scope, 'team', readTeam);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [status, setStatus] = useState<'idle' | 'pending' | 'saved' | 'failed'>(
    'idle',
  );
  const active = useRef(false);
  const pending = useRef(false);
  const organizationId = scope.membership.organizationId;

  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  async function applyChange(operation: Operation) {
    if (!active.current || pending.current) return;
    pending.current = true;
    setStatus('pending');
    try {
      switch (operation.kind) {
        case 'role':
          await updateMemberRole(
            organizationId,
            operation.membershipId,
            operation.role,
          );
          break;
        case 'transfer':
          await transferOwnership(organizationId, operation.membershipId);
          break;
        case 'remove':
          await removeMember(organizationId, operation.membershipId);
          break;
      }
      if (!active.current) return;
      setConfirmation(null);
      await Promise.all([
        operation.kind === 'remove' ? roster.restart() : roster.refetch(),
        recheckSession(),
      ]);
      if (active.current) setStatus('saved');
    } catch (error) {
      if (!active.current) return;
      if (error instanceof ApiError && [401, 403, 404].includes(error.status))
        void recheckSession();
      setStatus('failed');
    } finally {
      pending.current = false;
    }
  }

  const busy = status === 'pending';
  const pages = (
    <OrganizationPagination list={roster} label="Team pages" disabled={busy} />
  );

  if (roster.isError) {
    return (
      <>
        <OrganizationPageError
          list={roster}
          message="Could not load the team."
        />
        {pages}
      </>
    );
  }
  if (!roster.data) {
    return (
      <>
        <div className="ui-state" role="status">
          Loading the team…
        </div>
        {pages}
      </>
    );
  }
  if (roster.data.length === 0) {
    return (
      <>
        <p className="ui-empty">
          {roster.pageNumber === 1
            ? 'No team members.'
            : 'No more team members.'}
        </p>
        {pages}
      </>
    );
  }

  return (
    <div className="insight-admin">
      {status === 'failed' && (
        <p className="insight-feedback" role="alert">
          Could not update the team. Check permissions and try again.
        </p>
      )}
      <p className="insight-feedback" role="status">
        {status === 'saved' ? 'Team updated.' : ''}
      </p>
      <ul className="insight-card insight-roster">
        {roster.data.map((member) => {
          const ownMembership = member.userId === scope.userId;
          const actions = memberActions(
            scope.membership.role,
            member.role,
            ownMembership,
          );
          const selected =
            confirmation?.membershipId === member.id ? confirmation : null;
          return (
            <li key={member.id}>
              <div className="insight-person">
                <div className="insight-person-info">
                  <h2>
                    {member.displayName}
                    {ownMembership ? ' (you)' : ''}
                  </h2>
                  <p>{member.email}</p>
                </div>
                <span className="ui-badge">{roleLabels[member.role]}</span>
                <div className="insight-actions">
                  {actions.changeRole && (
                    <RoleForm
                      key={member.role}
                      member={member}
                      disabled={busy}
                      save={(role) =>
                        void applyChange({
                          kind: 'role',
                          membershipId: member.id,
                          role,
                        })
                      }
                    />
                  )}
                  {actions.remove && (
                    <button
                      className="ui-secondary"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setConfirmation({
                          kind: 'remove',
                          membershipId: member.id,
                        })
                      }
                    >
                      Remove member
                    </button>
                  )}
                  {actions.transferOwnership && (
                    <button
                      className="ui-secondary"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setConfirmation({
                          kind: 'transfer',
                          membershipId: member.id,
                        })
                      }
                    >
                      Transfer ownership
                    </button>
                  )}
                </div>
              </div>
              {selected && (
                <div
                  className="confirmation"
                  role="group"
                  aria-label="Confirm team change"
                >
                  <p>
                    {selected.kind === 'transfer'
                      ? `Make ${member.displayName} the owner? Your role will become Admin.`
                      : `Remove ${member.displayName} from this organization?`}
                  </p>
                  <div className="record-actions">
                    <button
                      className="ui-primary"
                      type="button"
                      disabled={busy}
                      onClick={() => void applyChange(selected)}
                    >
                      {selected.kind === 'transfer'
                        ? 'Confirm transfer'
                        : 'Confirm removal'}
                    </button>
                    <button
                      className="ui-secondary"
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmation(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {pages}
    </div>
  );
}

export function TeamPage({ scope }: { scope: OrganizationScope }) {
  return (
    <>
      <PageHeader
        title="Team"
        description="Manage access to this organization."
      />
      {canManageTeam(scope.membership.role) ? (
        <TeamRoster scope={scope} />
      ) : (
        <div className="ui-empty">
          <Icon name="shield" />
          <p>Owners and admins can view and manage the team.</p>
          <p>Your role in {scope.membership.organizationName} is Member.</p>
        </div>
      )}
    </>
  );
}
