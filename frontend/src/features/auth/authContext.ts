import { createContext } from 'react';

export interface AuthContextValue {
  /** Login of the signed-in user, or `null` when signed out. */
  login: string | null;
  signIn: (token: string, login: string) => void;
  signOut: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
