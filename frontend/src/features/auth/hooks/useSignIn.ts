import { useMutation } from '@tanstack/react-query';

import { http } from '@/api/client';
import type { LoginRequest, RegisterRequest, TokenResponse, UserResponse } from '@/api/types';

import { useAuth } from './useAuth';

function requestToken(credentials: LoginRequest): Promise<TokenResponse> {
  return http.json<TokenResponse>('/auth/login', {
    method: 'POST',
    body: credentials,
    auth: false,
  });
}

/** Sign in with a login or an email; the account's login comes back from the server. */
export function useSignIn() {
  const { signIn } = useAuth();
  return useMutation({
    mutationFn: requestToken,
    onSuccess: (token) => {
      signIn(token.access_token, token.login);
    },
  });
}

/**
 * Register and get a token with the same credentials. Signing in is left to the caller: the sign-up
 * page first asks to check the email, and signing in there would send the user straight on.
 */
export function useRegister() {
  return useMutation({
    mutationFn: async (payload: RegisterRequest) => {
      await http.json<UserResponse>('/auth/register', {
        method: 'POST',
        body: payload,
        auth: false,
      });
      return requestToken({ login: payload.login, password: payload.password });
    },
  });
}
