import { tokenExpiresAt } from '@/lib/jwt';

export const AUTH_STORAGE_KEY = 'projecthub.auth';

export interface StoredSession {
  token: string;
  /** The login used to sign in; the server matches logins exactly, so this is the stored login. */
  login: string;
}

function isStoredSession(value: unknown): value is StoredSession {
  if (typeof value !== 'object' || value === null) return false;
  const session = value as Partial<StoredSession>;
  return typeof session.token === 'string' && typeof session.login === 'string';
}

function read(): StoredSession | null {
  const raw = localStorage.getItem(AUTH_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isStoredSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** The only place that knows where the access token lives. */
export const authStorage = {
  getSession: read,

  getToken(): string | null {
    return read()?.token ?? null;
  },

  /** The stored session if its token has not expired yet. */
  getActiveSession(now = Date.now()): StoredSession | null {
    const session = read();
    if (!session) return null;
    const expiresAt = tokenExpiresAt(session.token);
    return expiresAt !== null && expiresAt > now ? session : null;
  },

  save(session: StoredSession): void {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  },

  clear(): void {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  },
};
