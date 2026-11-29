import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type ReactNode,
  createContext,
  useContext,
  useRef,
  useState,
} from 'react';
import { ApiError } from './api';
import { readSession, type SessionView } from './session-api';

const sessionKey = ['session'] as const;
const organizationKey = ['organization'] as const;

type SessionContextValue = {
  session: SessionView | null | undefined;
  unavailable: boolean;
  changing: boolean;
  changeSession: (request: () => Promise<SessionView | null>) => Promise<void>;
  recheckSession: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const locked = useRef(false);
  const [changing, setChanging] = useState(false);

  function releaseOrganizationData(
    previous: SessionView | null | undefined,
    next: SessionView | null,
  ) {
    const previousMembership = previous?.memberships.find(
      ({ organizationId }) => organizationId === previous.activeOrganizationId,
    );
    const nextMembership = next?.memberships.find(
      ({ organizationId }) => organizationId === next.activeOrganizationId,
    );
    if (
      previous?.user.id !== next?.user.id ||
      previous?.activeOrganizationId !== next?.activeOrganizationId ||
      previousMembership?.membershipId !== nextMembership?.membershipId ||
      previousMembership?.role !== nextMembership?.role
    ) {
      queryClient.removeQueries({ queryKey: organizationKey });
    }
  }

  const query = useQuery({
    queryKey: sessionKey,
    queryFn: async ({ signal }) => {
      const next = await readSession(signal);
      if (!signal.aborted) {
        releaseOrganizationData(queryClient.getQueryData(sessionKey), next);
      }
      return next;
    },
    enabled: !changing,
    retry: false,
    networkMode: 'always',
  });

  function recheckSession() {
    return queryClient.invalidateQueries({ queryKey: sessionKey });
  }

  async function changeSession(request: () => Promise<SessionView | null>) {
    if (locked.current) {
      throw new Error('Another account action is in progress.');
    }
    locked.current = true;
    setChanging(true);
    let expired = false;
    try {
      await queryClient.cancelQueries({ queryKey: sessionKey });
      const next = await request();
      await queryClient.cancelQueries({ queryKey: sessionKey });
      releaseOrganizationData(queryClient.getQueryData(sessionKey), next);
      queryClient.setQueryData(sessionKey, next);
    } catch (error) {
      expired = error instanceof ApiError && error.status === 401;
      if (expired) {
        releaseOrganizationData(queryClient.getQueryData(sessionKey), null);
        queryClient.setQueryData(sessionKey, null);
      }
      throw error;
    } finally {
      locked.current = false;
      setChanging(false);
      if (expired) {
        void recheckSession();
      }
    }
  }

  return (
    <SessionContext.Provider
      value={{
        session: query.isError ? undefined : query.data,
        unavailable: query.isError,
        changing,
        changeSession,
        recheckSession,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('The account session is unavailable.');
  }
  return context;
}
