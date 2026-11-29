import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState, type ReactNode } from 'react';

import { authStorage } from '@/api/authStorage';
import { abandonSession } from '@/api/session';

import { AuthContext } from './authContext';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [login, setLogin] = useState(() => authStorage.getActiveSession()?.login ?? null);

  const signIn = useCallback((token: string, signedInLogin: string) => {
    authStorage.save({ token, login: signedInLogin });
    setLogin(signedInLogin);
  }, []);

  const signOut = useCallback(() => {
    authStorage.clear();
    abandonSession();
    queryClient.clear();
    setLogin(null);
  }, [queryClient]);

  const value = useMemo(() => ({ login, signIn, signOut }), [login, signIn, signOut]);
  return <AuthContext value={value}>{children}</AuthContext>;
}
