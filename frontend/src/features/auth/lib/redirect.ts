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
