import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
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
    <form className="inline-form" onSubmit={submit}>
      <label>
        Role for {member.displayName}
        <select name="role" defaultValue={member.role} disabled={disabled}>
          <option value="MEMBER">Member</option>
          <option value="ADMIN">Admin</option>
        </select>
      </label>
      <button type="submit" disabled={disabled}>
        Save role
      </button>
    </form>
  );
}

function TeamRoster({ scope }: { scope: OrganizationScope }) {
  const { recheckSession } = useSession();
  const request = useOrganizationRequest();
  const roster = useOrganizationPage(scope, 'team', readTeam);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const organizationId = scope.membership.organizationId;

  const change = useMutation({
    mutationFn: (operation: Operation) =>
      request(() => {
        switch (operation.kind) {
          case 'role':
            return updateMemberRole(
              organizationId,
              operation.membershipId,
              operation.role,
            );
          case 'transfer':
            return transferOwnership(organizationId, operation.membershipId);
          case 'remove':
            return removeMember(organizationId, operation.membershipId);
        }
      }),
    networkMode: 'always',
    onSuccess: (_result, operation) => {
      setConfirmation(null);
      return Promise.all([
        operation.kind === 'remove' ? roster.restart() : roster.refetch(),
        recheckSession(),
      ]);
    },
  });

  const pages = (
    <OrganizationPagination
      list={roster}
      label="Team pages"
      disabled={change.isPending}
    />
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
        <div className="panel">
          <p role="status">Loading the team…</p>
        </div>
        {pages}
      </>
    );
  }
  if (roster.data.length === 0) {
    return (
      <>
        <p>
          {roster.pageNumber === 1
            ? 'No team members.'
            : 'No more team members.'}
        </p>
        {pages}
      </>
    );
  }

  return (
    <>
      {change.isError && (
        <p role="alert">
          Could not update the team. Check permissions and try again.
        </p>
      )}
      <p role="status">{change.isSuccess ? 'Team updated.' : ''}</p>
      <ul className="record-list">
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
            <li className="panel" key={member.id}>
              <h2>
                {member.displayName}
                {ownMembership ? ' (you)' : ''}
              </h2>
              <p>{member.email}</p>
              <p>{roleLabels[member.role]}</p>
              {actions.changeRole && (
                <RoleForm
                  key={member.role}
                  member={member}
                  disabled={change.isPending}
                  save={(role) =>
                    change.mutate({
                      kind: 'role',
                      membershipId: member.id,
                      role,
                    })
                  }
                />
              )}
              <div className="record-actions">
                {actions.remove && (
                  <button
                    type="button"
                    disabled={change.isPending}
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
                    type="button"
                    disabled={change.isPending}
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
                      type="button"
                      disabled={change.isPending}
                      onClick={() => change.mutate(selected)}
                    >
                      {selected.kind === 'transfer'
                        ? 'Confirm transfer'
                        : 'Confirm removal'}
                    </button>
                    <button
                      type="button"
                      disabled={change.isPending}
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
    </>
  );
}

export function TeamPage({ scope }: { scope: OrganizationScope }) {
  return (
    <>
      <h1>Team</h1>
      {canManageTeam(scope.membership.role) ? (
        <TeamRoster scope={scope} />
      ) : (
        <div className="panel">
          <p>Owners and admins can view and manage the team.</p>
          <p>Your role in {scope.membership.organizationName} is Member.</p>
        </div>
      )}
    </>
  );
}
