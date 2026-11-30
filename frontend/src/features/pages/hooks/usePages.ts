import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';

import { errorMessage, isApiError } from '@/api/ApiError';
import { http } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { Page, PageSummary } from '@/api/types';
import { toast } from '@/components/toastStore';
import { projectPath } from '@/lib/paths';

import { applyMove, subtreeIds } from '../lib/tree';
import { useActivePageId } from './useActivePageId';

export function usePages(projectId: number) {
  return useQuery({
    queryKey: queryKeys.pages(projectId),
    queryFn: ({ signal }) => http.json<PageSummary[]>(`/projects/${projectId}/pages`, { signal }),
  });
}

export function pageQuery(pageId: number) {
  return queryOptions({
    queryKey: queryKeys.page(pageId),
    queryFn: ({ signal }) => http.json<Page>(`/pages/${pageId}`, { signal }),
  });
}

export function usePage(pageId: number) {
  return useQuery(pageQuery(pageId));
}

function summaryOf(page: Page): PageSummary {
  const { id, project_id, parent_id, title, position, revision, created_at, updated_at } = page;
  return { id, project_id, parent_id, title, position, revision, created_at, updated_at };
}

/** Put a page returned by the API into the tree and detail caches. */
export function useStorePage() {
  const queryClient = useQueryClient();
  return (page: Page) => {
    queryClient.setQueryData(queryKeys.page(page.id), page);
    queryClient.setQueryData<PageSummary[]>(queryKeys.pages(page.project_id), (pages) => {
      if (!pages) return pages;
      const summary = summaryOf(page);
      return pages.some((item) => item.id === page.id)
        ? pages.map((item) => (item.id === page.id ? summary : item))
        : [...pages, summary];
    });
  };
}

export function useCreatePage(projectId: number) {
  const storePage = useStorePage();
  return useMutation({
    mutationFn: (parentId: number | null) =>
      http.json<Page>(`/projects/${projectId}/pages`, {
        method: 'POST',
        body: { title: 'Untitled', parent_id: parentId },
      }),
    onSuccess: storePage,
    onError: (error) => {
      toast.error(errorMessage(error));
    },
  });
}

interface DraftPageInput {
  parentId: number;
  title: string;
  content: string;
}

/**
 * Create a page with a title and text (a draft written by the AI): the normal page creation, then a
 * first save of its text. If that save fails, the page exists without text, and the user is told so.
 */
export function useCreateDraftPage(projectId: number) {
  const storePage = useStorePage();
  return useMutation({
    mutationFn: async ({ parentId, title, content }: DraftPageInput) => {
      const created = await http.json<Page>(`/projects/${projectId}/pages`, {
        method: 'POST',
        body: { title, parent_id: parentId },
      });
      storePage(created);
      if (!content) return created;
      try {
        return await http.json<Page>(`/pages/${created.id}`, {
          method: 'PATCH',
          body: { content_md: content, base_revision: created.revision },
        });
      } catch (error) {
        toast.error(`The page was created, but its text was not saved: ${errorMessage(error)}`);
        return created;
      }
    },
    onSuccess: storePage,
    onError: (error) => {
      toast.error(errorMessage(error));
    },
  });
}

interface RenameInput {
  page: PageSummary;
  title: string;
}

/**
 * Rename from the tree. Only the title is sent, so on a revision conflict the rename is safely
 * applied again on top of the latest revision instead of bothering the user.
 */
export function useRenamePage() {
  const storePage = useStorePage();
  return useMutation({
    mutationFn: async ({ page, title }: RenameInput) => {
      const patch = (revision: number) =>
        http.json<Page>(`/pages/${page.id}`, {
          method: 'PATCH',
          body: { title, base_revision: revision },
        });
      try {
        return await patch(page.revision);
      } catch (error) {
        if (isApiError(error) && error.currentRevision !== undefined) {
          return patch(error.currentRevision);
        }
        throw error;
      }
    },
    onSuccess: storePage,
    onError: (error) => {
      toast.error(errorMessage(error));
    },
  });
}

interface MoveInput {
  pageId: number;
  parentId: number | null;
  position: number;
}

/** Move a page; the tree updates at once and rolls back if the server refuses. */
export function useMovePage(projectId: number) {
  const queryClient = useQueryClient();
  const key = queryKeys.pages(projectId);
  return useMutation({
    mutationFn: ({ pageId, parentId, position }: MoveInput) =>
      http.json<Page>(`/pages/${pageId}/move`, {
        method: 'PATCH',
        body: { parent_id: parentId, position },
      }),
    onMutate: async ({ pageId, parentId, position }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<PageSummary[]>(key);
      if (previous) {
        queryClient.setQueryData(key, applyMove(previous, pageId, parentId, position));
      }
      return { previous };
    },
    onError: (error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
      toast.error(errorMessage(error));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/**
 * Move a page and its subpages to the trash. If the open page was among them, go to the project
 * home. This runs in the hook's own `onSuccess`, which still fires after the tree unmounts (an empty
 * tree is not rendered).
 */
export function useTrashPage(projectId: number) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const activePageId = useActivePageId();
  return useMutation({
    mutationFn: (pageId: number) => http.empty(`/pages/${pageId}`, { method: 'DELETE' }),
    onSuccess: (_, pageId) => {
      const pages = queryClient.getQueryData<PageSummary[]>(queryKeys.pages(projectId)) ?? [];
      const removed = subtreeIds(pages, pageId);
      queryClient.setQueryData<PageSummary[]>(queryKeys.pages(projectId), (current) =>
        current?.filter((page) => !removed.has(page.id)),
      );
      // Invalidated, not removed: an open editor keeps its data (and unsaved text) and learns from
      // the refetch that the page is gone.
      removed.forEach((id) => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.page(id), exact: true });
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.pages(projectId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trash(projectId) });
      toast.success('Moved to the trash');
      if (activePageId !== null && removed.has(activePageId)) void navigate(projectPath(projectId));
    },
    onError: (error) => {
      toast.error(errorMessage(error));
    },
  });
}
