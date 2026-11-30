import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { Invitation, InviteResult, Member } from '@/api/types';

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

/** Pending invitations; only the owner may list them, so others never ask (a 403 would look like lost access). */
export function useInvitations(projectId: number, isOwner: boolean) {
  return useQuery({
    queryKey: queryKeys.invitations(projectId),
    queryFn: ({ signal }) =>
      http.json<Invitation[]>(`/projects/${projectId}/invitations`, { signal }),
    enabled: isOwner,
  });
}

/** Add a verified account with the address at once, or email it an invitation. */
export function useInvite(projectId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (email: string) =>
      http.json<InviteResult>(`/projects/${projectId}/invitations`, {
        method: 'POST',
        body: { email },
      }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.members(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.invitations(projectId) }),
      ]),
  });
}

export function useResendInvitation(projectId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: number) =>
      http.json<Invitation>(`/projects/${projectId}/invitations/${invitationId}/resend`, {
        method: 'POST',
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.invitations(projectId) }),
  });
}

export function useRevokeInvitation(projectId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: number) =>
      http.empty(`/projects/${projectId}/invitations/${invitationId}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.invitations(projectId) }),
  });
}
