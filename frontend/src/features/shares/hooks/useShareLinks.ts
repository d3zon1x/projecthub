import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { CreatedShareLink, ShareLink, ShareLinkCreateRequest } from '@/api/types';

/** The page's links that still work, newest first. */
export function useShareLinks(pageId: number) {
  return useQuery({
    queryKey: queryKeys.shareLinks(pageId),
    queryFn: ({ signal }) => http.json<ShareLink[]>(`/pages/${pageId}/shares`, { signal }),
  });
}

export function useCreateShareLink(pageId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: ShareLinkCreateRequest) =>
      http.json<CreatedShareLink>(`/pages/${pageId}/shares`, { method: 'POST', body: request }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.shareLinks(pageId) }),
  });
}

export function useRevokeShareLink(pageId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (shareLinkId: number) =>
      http.empty(`/pages/${pageId}/shares/${shareLinkId}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.shareLinks(pageId) }),
  });
}
