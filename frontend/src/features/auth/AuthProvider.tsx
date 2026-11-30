import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { AUTH_STORAGE_KEY, authStorage, type StoredSession } from '@/api/authStorage';
import { abandonSession, setTabUser } from '@/api/session';
import { tokenUserId } from '@/lib/jwt';

import { AuthContext, type CurrentUser } from './authContext';
import { SessionChangedDialog, type SessionChange } from './components/SessionChangedDialog';

function userOf(session: StoredSession | null): CurrentUser | null {
  const userId = session ? tokenUserId(session.token) : null;
  return session && userId !== null ? { login: session.login, userId } : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(() => userOf(authStorage.getActiveSession()));
  const [sessionChange, setSessionChange] = useState<SessionChange | null>(null);

  useEffect(() => {
    setTabUser(user?.userId ?? null);
  }, [user]);

  // Another tab signing out or in as someone else must not change whom this tab works for.
  useEffect(() => {
    if (user === null) return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== AUTH_STORAGE_KEY && event.key !== null) return;
      const stored = userOf(authStorage.getSession());
      if (stored?.userId === user.userId) return;
      queryClient.clear();
      setSessionChange(stored ? 'other-user' : 'signed-out');
    };
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, [user, queryClient]);

  const signIn = useCallback((token: string, login: string) => {
    const session = { token, login };
    authStorage.save(session);
    const signedIn = userOf(session);
    setTabUser(signedIn?.userId ?? null);
    setUser(signedIn);
  }, []);

  const signOut = useCallback(() => {
    setTabUser(null);
    authStorage.clear();
    abandonSession();
    queryClient.clear();
    setUser(null);
  }, [queryClient]);

  const value = useMemo(() => ({ user, signIn, signOut }), [user, signIn, signOut]);
  return (
    <AuthContext value={value}>
      {children}
      {sessionChange && <SessionChangedDialog change={sessionChange} />}
    </AuthContext>
  );
}
