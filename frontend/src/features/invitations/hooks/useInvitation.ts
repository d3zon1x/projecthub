import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { AcceptedInvitation, InvitationPreview } from '@/api/types';

/** The invitation behind an emailed link; readable without signing in (`auth: false`). */
export function useInvitationPreview(token: string) {
  return useQuery({
    queryKey: queryKeys.invitationPreview(token),
    queryFn: ({ signal }) =>
      http.json<InvitationPreview>(`/invitations/${encodeURIComponent(token)}`, {
        signal,
        auth: false,
      }),
    enabled: token !== '',
  });
}

export function useAcceptInvitation(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      http.json<AcceptedInvitation>(`/invitations/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
      }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.projects }),
        queryClient.invalidateQueries({ queryKey: queryKeys.me }),
      ]),
  });
}
