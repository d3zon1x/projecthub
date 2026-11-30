/** Location state of the "Check your email" page shown after asking for a password reset link. */
export interface CheckEmailState {
  resetEmail: string;
}

export function checkEmailState(email: string): CheckEmailState {
  return { resetEmail: email.trim() };
}

export function readCheckEmailState(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('resetEmail' in state)) return null;
  return typeof state.resetEmail === 'string' ? state.resetEmail : null;
}
