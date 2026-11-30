import { createContext } from 'react';

export interface CurrentUser {
  login: string;
  /** From the token's `sub` claim; keys data stored on this device, such as draft backups. */
  userId: number;
}

export interface AuthContextValue {
  /** The signed-in user, or `null` when signed out. */
  user: CurrentUser | null;
  signIn: (token: string, login: string) => void;
  signOut: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
