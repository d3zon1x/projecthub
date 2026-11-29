import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { Member } from '@/api/types';

export function useMembers(projectId: number) {
  return useQuery({
    queryKey: queryKeys.members(projectId),
    queryFn: ({ signal }) => http.json<Member[]>(`/projects/${projectId}/members`, { signal }),
  });
}

export function useAddMember(projectId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (login: string) =>
      http.json<Member>(`/projects/${projectId}/members`, { method: 'POST', body: { login } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.members(projectId) }),
  });
}

/** Removes a participant (owner) or the current user (leaving the project). */
export function useRemoveMember(projectId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (login: string) =>
      http.empty(`/projects/${projectId}/members/${encodeURIComponent(login)}`, {
        method: 'DELETE',
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.members(projectId) }),
  });
}
