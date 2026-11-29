import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { http } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { PageSearchResult } from '@/api/types';
import { useDebouncedValue } from '@/lib/useDebouncedValue';

export const SEARCH_DEBOUNCE_MS = 250;
const SEARCH_LIMIT = 20;
/** The backend accepts queries of 1–200 characters. */
const QUERY_MAX = 200;

/** Full-text search over a project's pages, sent once typing pauses. */
export function useSearch(projectId: number, input: string) {
  const query = useDebouncedValue(input.trim().slice(0, QUERY_MAX), SEARCH_DEBOUNCE_MS);
  const result = useQuery({
    queryKey: queryKeys.search(projectId, query),
    queryFn: ({ signal }) =>
      http.json<PageSearchResult[]>(`/projects/${projectId}/pages`, {
        query: { q: query, limit: SEARCH_LIMIT },
        signal,
      }),
    enabled: query.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
  return { ...result, query };
}
