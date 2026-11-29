import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { Page, TrashedPage } from '@/api/types';

/** Pages in the trash whose parent is not in the trash (their subpages come back with them). */
export function useTrash(projectId: number) {
  return useQuery({
    queryKey: queryKeys.trash(projectId),
    queryFn: ({ signal }) => http.json<TrashedPage[]>(`/projects/${projectId}/trash`, { signal }),
  });
}

function useRefreshTrashAndTree(projectId: number) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.trash(projectId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.pages(projectId) });
  };
}

export function useRestorePage(projectId: number) {
  const refresh = useRefreshTrashAndTree(projectId);
  return useMutation({
    mutationFn: (pageId: number) => http.json<Page>(`/pages/${pageId}/restore`, { method: 'POST' }),
    onSuccess: refresh,
  });
}

export function useDeletePermanently(projectId: number) {
  const refresh = useRefreshTrashAndTree(projectId);
  return useMutation({
    mutationFn: (pageId: number) => http.empty(`/pages/${pageId}/permanent`, { method: 'DELETE' }),
    onSuccess: refresh,
  });
}
