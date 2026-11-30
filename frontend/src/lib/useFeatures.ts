import { useQuery } from '@tanstack/react-query';

import { http } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { Features } from '@/api/types';

function useFeaturesQuery() {
  return useQuery({
    queryKey: queryKeys.features,
    queryFn: ({ signal }) => http.json<Features>('/features', { signal, auth: false }),
    staleTime: Infinity,
  });
}

/** Optional features the server has configured; everything counts as off until it answers. */
export function useFeatures(): Features {
  return useFeaturesQuery().data ?? { ai: false, google: false };
}

/** Whether the server has said which features it has; until then they count as off. */
export function useFeaturesKnown(): boolean {
  return useFeaturesQuery().data !== undefined;
}
