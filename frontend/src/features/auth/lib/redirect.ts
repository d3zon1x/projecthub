/** Where to go after signing in: the page the user tried to open, if it is a path inside this app. */
export function redirectTarget(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('from' in state)) return '/';
  const { from } = state;
  if (typeof from !== 'object' || from === null) return '/';
  const { pathname, search } = from as { pathname?: unknown; search?: unknown };
  if (typeof pathname !== 'string' || !pathname.startsWith('/') || pathname.startsWith('//'))
    return '/';
  if (pathname === '/login' || pathname === '/register') return '/';
  return pathname + (typeof search === 'string' ? search : '');
}

/** A page of this app to continue at after signing in: a path that is not a sign-in page, else `/`. */
export function appPath(path: string): string {
  const [pathname = '', search = ''] = path.split(/(?=\?)/, 2);
  return redirectTarget({ from: { pathname, search } });
}

/** Where "Continue with Google" starts, coming back to `target` afterwards. */
export function googleStartUrl(target: string): string {
  return `/api/v1/auth/google/start?redirect=${encodeURIComponent(target)}`;
}

const GOOGLE_ERRORS: Record<string, string> = {
  cancelled: 'Signing in with Google was cancelled.',
  expired: 'The Google sign-in took too long or was started in another window. Try again.',
  failed: 'Signing in with Google did not work. Try again, or sign in with your password.',
};

/** The message for `?google_error=` after a Google sign-in came back without success. */
export function googleErrorMessage(reason: string | null): string | null {
  if (reason === null) return null;
  return GOOGLE_ERRORS[reason] ?? GOOGLE_ERRORS.failed ?? null;
}
