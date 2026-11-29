import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from './api';
import {
  type OrganizationScope,
  RetryPanel,
  organizationKey,
  useOrganizationRequest,
} from './organization-scope';
import { organizationPageSize } from './organizations-api';

export function useOrganizationPage<T extends { id: string }>(
  scope: OrganizationScope,
  resource: Parameters<typeof organizationKey>[1],
  load: (
    organizationId: string,
    after: string | null,
    signal: AbortSignal,
  ) => Promise<T[]>,
  filters?: object,
) {
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const client = useQueryClient();
  const request = useOrganizationRequest();
  const key = filters
    ? [...organizationKey(scope, resource), filters]
    : organizationKey(scope, resource);
  const after = cursors.at(-1) ?? null;
  const query = useQuery({
    queryKey: [...key, after],
    queryFn: ({ signal }) =>
      request(() => load(scope.membership.organizationId, after, signal)),
    gcTime: 0,
    networkMode: 'always',
    retry: false,
  });
  const lastId =
    query.data?.length === organizationPageSize
      ? query.data.at(-1)?.id
      : undefined;
  const hasNext =
    !query.isError && lastId !== undefined && !cursors.includes(lastId);

  function next() {
    if (hasNext) {
      setCursors((history) =>
        history.at(-1) === after ? [...history, lastId] : history,
      );
    }
  }

  function previous() {
    setCursors((history) =>
      history.length > 1 && history.at(-1) === after
        ? history.slice(0, -1)
        : history,
    );
  }

  function restart() {
    setCursors([null]);
    return client.invalidateQueries({ queryKey: [...key, null], exact: true });
  }

  return {
    data: query.data,
    isError: query.isError,
    isFetching: query.isFetching,
    refetch: query.refetch,
    pageNumber: cursors.length,
    hasNext,
    next,
    previous,
    restart,
    missingCursor:
      after !== null &&
      query.error instanceof ApiError &&
      query.error.status === 404,
  };
}

type Pagination = Pick<
  ReturnType<typeof useOrganizationPage>,
  'pageNumber' | 'hasNext' | 'next' | 'previous' | 'isFetching'
>;

export function OrganizationPagination({
  list,
  label,
  disabled,
}: {
  list: Pagination;
  label: string;
  disabled: boolean;
}) {
  const { pageNumber, hasNext, next, previous, isFetching } = list;
  if (pageNumber === 1 && !hasNext && !isFetching) return null;

  return (
    <nav className="record-actions" aria-label={label}>
      <button
        type="button"
        disabled={disabled || pageNumber === 1}
        onClick={previous}
      >
        Previous page
      </button>
      <span aria-live="polite">Page {pageNumber}</span>
      <button
        type="button"
        disabled={disabled || !hasNext || isFetching}
        onClick={next}
      >
        Next page
      </button>
    </nav>
  );
}

export function OrganizationPageError({
  list,
  message,
}: {
  list: Pick<
    ReturnType<typeof useOrganizationPage>,
    'missingCursor' | 'restart' | 'refetch'
  >;
  message: string;
}) {
  const { missingCursor, restart, refetch } = list;
  return (
    <RetryPanel
      message={
        missingCursor
          ? 'The list position is unavailable. Return to the first page.'
          : message
      }
      retryLabel={missingCursor ? 'Go to first page' : 'Try again'}
      retry={() => void (missingCursor ? restart() : refetch())}
    />
  );
}
