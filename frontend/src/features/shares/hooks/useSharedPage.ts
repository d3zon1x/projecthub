import { useQuery } from '@tanstack/react-query';

import { http } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { SharedPage } from '@/api/types';

/**
 * A page opened through a share link. The request carries no token (`auth: false`): the link is
 * the only credential, and whoever is signed in on this device does not matter.
 */
export function useSharedPage(token: string, pageId: number | null) {
  const base = `/public/shares/${encodeURIComponent(token)}`;
  return useQuery({
    queryKey: queryKeys.sharedPage(token, pageId),
    queryFn: ({ signal }) =>
      http.json<SharedPage>(pageId === null ? base : `${base}/pages/${pageId}`, {
        signal,
        auth: false,
      }),
  });
}
