import { use } from 'react';

import { AuthContext, type AuthContextValue, type CurrentUser } from '../authContext';

export function useAuth(): AuthContextValue {
  const context = use(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

/** The signed-in user; only for components rendered behind `RequireAuth`. */
export function useCurrentUser(): CurrentUser {
  const { user } = useAuth();
  if (user === null) throw new Error('useCurrentUser must be used behind RequireAuth');
  return user;
}

/** Login of the signed-in user; only for components rendered behind `RequireAuth`. */
export function useCurrentLogin(): string {
  return useCurrentUser().login;
}
