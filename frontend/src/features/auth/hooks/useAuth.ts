import { use } from 'react';

import { AuthContext, type AuthContextValue } from '../authContext';

export function useAuth(): AuthContextValue {
  const context = use(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

/** Login of the signed-in user; only for components rendered behind `RequireAuth`. */
export function useCurrentLogin(): string {
  const { login } = useAuth();
  if (login === null) throw new Error('useCurrentLogin must be used behind RequireAuth');
  return login;
}
