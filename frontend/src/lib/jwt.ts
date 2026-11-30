function readClaims(token: string): Record<string, unknown> | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const claims: unknown = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof claims === 'object' && claims !== null
      ? (claims as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Expiry of a JWT in epoch milliseconds, read from its `exp` claim; `null` if the token cannot be read. */
export function tokenExpiresAt(token: string): number | null {
  const exp = readClaims(token)?.exp;
  return typeof exp === 'number' ? exp * 1000 : null;
}

/** The user id in the token's `sub` claim; `null` if the token cannot be read. */
export function tokenUserId(token: string): number | null {
  const sub = readClaims(token)?.sub;
  const id = typeof sub === 'string' ? Number(sub) : NaN;
  return Number.isInteger(id) && id > 0 ? id : null;
}
