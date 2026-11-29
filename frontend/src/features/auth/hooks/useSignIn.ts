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

export function useSignIn() {
  const { signIn } = useAuth();
  return useMutation({
    mutationFn: requestToken,
    onSuccess: (token, credentials) => {
      signIn(token.access_token, credentials.login);
    },
  });
}

/** Register the user, then sign in with the same credentials. */
export function useRegister() {
  const { signIn } = useAuth();
  return useMutation({
    mutationFn: async (payload: RegisterRequest) => {
      await http.json<UserResponse>('/auth/register', {
        method: 'POST',
        body: payload,
        auth: false,
      });
      return requestToken({ login: payload.login, password: payload.password });
    },
    onSuccess: (token, payload) => {
      signIn(token.access_token, payload.login);
    },
  });
}
