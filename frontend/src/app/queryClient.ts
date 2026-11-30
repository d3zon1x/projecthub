import { QueryCache, QueryClient, type QueryKey } from '@tanstack/react-query';

import { isApiError } from '@/api/ApiError';
import { queryKeys } from '@/api/queryKeys';

const MAX_RETRIES = 2;

/** Retry network and server errors; a 4xx answer will not change by asking again. */
function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isApiError(error) && error.status >= 400 && error.status < 500) return false;
  return failureCount < MAX_RETRIES;
}

/** The project a query key belongs to (`['projects', id, ...]`), if any. */
function projectIdOf(queryKey: QueryKey): number | null {
  const [scope, id] = queryKey;
  return scope === 'projects' && typeof id === 'number' ? id : null;
}

export function createQueryClient(): QueryClient {
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      // A 403/404 inside a project usually means the user lost access to it (removed, project
      // deleted). Checking the project again lets the workspace show that instead of stale data.
      onError: (error, query) => {
        const projectId = projectIdOf(query.queryKey);
        const lostAccess = isApiError(error) && (error.status === 403 || error.status === 404);
        if (!lostAccess || projectId === null || query.queryKey.length === 2) return;
        void queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId), exact: true });
      },
    }),
    defaultOptions: {
      queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: shouldRetry },
    },
  });
  return queryClient;
}
