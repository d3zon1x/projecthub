import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { AcceptedResponse, ChangeEmailRequest, Me, ResetPasswordRequest } from '@/api/types';

/**
 * The signed-in account. Verifying usually happens in another tab (the emailed link), so this one
 * query is refetched when the window gets focus again.
 */
export function useMe() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: ({ signal }) => http.json<Me>('/auth/me', { signal }),
    refetchOnWindowFocus: true,
  });
}

/** Whether the account still needs a verified email (unknown while loading counts as no). */
export function useNeedsVerifiedEmail(): boolean {
  const me = useMe();
  return me.data !== undefined && !me.data.email_verified;
}

/** Confirm the email address with the token from the link; runs once per token. */
export function useEmailVerification(token: string) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: queryKeys.emailVerification(token),
    queryFn: async () => {
      const me = await http.json<Me>('/auth/verify-email', {
        method: 'POST',
        body: { token },
        auth: false,
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      return me;
    },
    enabled: token !== '',
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
}

export function useResendVerification() {
  return useMutation({
    mutationFn: () => http.json<AcceptedResponse>('/auth/verify-email/resend', { method: 'POST' }),
  });
}

export function useChangeEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: ChangeEmailRequest) =>
      http.json<Me>('/auth/me/email', { method: 'PUT', body: request }),
    onSuccess: (me) => {
      queryClient.setQueryData(queryKeys.me, me);
    },
  });
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: (email: string) =>
      http.json<AcceptedResponse>('/auth/password/forgot', {
        method: 'POST',
        body: { email },
        auth: false,
      }),
  });
}

export function useResetPassword() {
  return useMutation({
    mutationFn: (request: ResetPasswordRequest) =>
      http.empty('/auth/password/reset', { method: 'POST', body: request, auth: false }),
  });
}
