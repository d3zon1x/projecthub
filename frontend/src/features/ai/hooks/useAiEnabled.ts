import { useQuery } from '@tanstack/react-query';

import { http } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { Features } from '@/api/types';

/** Whether the server has the AI assistant configured; AI entries stay hidden until it says so. */
export function useAiEnabled(): boolean {
  const features = useQuery({
    queryKey: queryKeys.features,
    queryFn: ({ signal }) => http.json<Features>('/features', { signal, auth: false }),
    staleTime: Infinity,
  });
  return features.data?.ai === true;
}
