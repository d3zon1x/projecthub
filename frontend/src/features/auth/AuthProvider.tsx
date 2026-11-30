import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState, type ReactNode } from 'react';

import { authStorage, type StoredSession } from '@/api/authStorage';
import { abandonSession } from '@/api/session';
import { tokenUserId } from '@/lib/jwt';

import { AuthContext, type CurrentUser } from './authContext';

function userOf(session: StoredSession | null): CurrentUser | null {
  const userId = session ? tokenUserId(session.token) : null;
  return session && userId !== null ? { login: session.login, userId } : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(() => userOf(authStorage.getActiveSession()));

  const signIn = useCallback((token: string, login: string) => {
    const session = { token, login };
    authStorage.save(session);
    setUser(userOf(session));
  }, []);

  const signOut = useCallback(() => {
    authStorage.clear();
    abandonSession();
    queryClient.clear();
    setUser(null);
  }, [queryClient]);

  const value = useMemo(() => ({ user, signIn, signOut }), [user, signIn, signOut]);
  return <AuthContext value={value}>{children}</AuthContext>;
}
