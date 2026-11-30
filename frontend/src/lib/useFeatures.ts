import { useQuery } from '@tanstack/react-query';

import { http } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { Features } from '@/api/types';

/** Optional features the server has configured; everything counts as off until it answers. */
export function useFeatures(): Features {
  const features = useQuery({
    queryKey: queryKeys.features,
    queryFn: ({ signal }) => http.json<Features>('/features', { signal, auth: false }),
    staleTime: Infinity,
  });
  return features.data ?? { ai: false, google: false };
}
