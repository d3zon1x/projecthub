import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http, send } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { Page, PageVersion, PageVersionSummary } from '@/api/types';
import { useStorePage } from '@/features/pages/hooks/usePages';

export const VERSIONS_PAGE_SIZE = 50;

/**
 * Versions are paged by offset, newest first. A version created after the first page was loaded
 * shifts the list, so the next page repeats one entry; each version is kept once.
 */
function uniqueById(versions: PageVersionSummary[]): PageVersionSummary[] {
  const seen = new Set<number>();
  return versions.filter((version) => !seen.has(version.id) && seen.add(version.id));
}

/** Versions newest first, loaded 50 at a time. */
export function useVersions(pageId: number) {
  return useInfiniteQuery({
    queryKey: queryKeys.versions(pageId),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      http.json<PageVersionSummary[]>(`/pages/${pageId}/versions`, {
        query: { limit: VERSIONS_PAGE_SIZE, offset: pageParam },
        signal,
      }),
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length < VERSIONS_PAGE_SIZE ? undefined : allPages.length * VERSIONS_PAGE_SIZE,
    select: (data) => uniqueById(data.pages.flat()),
  });
}

export function useVersion(pageId: number, versionId: number) {
  return useQuery({
    queryKey: queryKeys.version(pageId, versionId),
    queryFn: ({ signal }) =>
      http.json<PageVersion>(`/pages/${pageId}/versions/${versionId}`, { signal }),
    staleTime: Infinity,
  });
}

/** Save the current revision as a version; `created` is false when it was already saved. */
export function useSaveVersion(pageId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (revision: number) => {
      const response = await send(`/pages/${pageId}/versions`, {
        method: 'POST',
        body: { base_revision: revision },
      });
      return { version: (await response.json()) as PageVersion, created: response.status === 201 };
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.versions(pageId) }),
  });
}

interface RestoreInput {
  versionId: number;
  revision: number;
}

/** Apply a version as a new revision; the server first saves the current state as a version. */
export function useRestoreVersion(pageId: number) {
  const queryClient = useQueryClient();
  const storePage = useStorePage();
  return useMutation({
    mutationFn: ({ versionId, revision }: RestoreInput) =>
      http.json<Page>(`/pages/${pageId}/versions/${versionId}/restore`, {
        method: 'POST',
        body: { base_revision: revision },
      }),
    onSuccess: (page) => {
      storePage(page);
      void queryClient.invalidateQueries({ queryKey: queryKeys.versions(pageId) });
    },
  });
}
