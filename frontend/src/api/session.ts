import { tokenUserId } from '@/lib/jwt';

import { ApiError } from './ApiError';

/**
 * Coordinates what happens when the access token expires.
 *
 * The first `401` opens a wait: listeners are told once (the app shows the sign-in dialog) and every
 * request that hits a `401` meanwhile waits on the same promise. Signing in again resolves it and the
 * requests are retried; signing out rejects it.
 */

type Listener = () => void;

interface PendingSignIn {
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: ApiError) => void;
}

const listeners = new Set<Listener>();
let pending: PendingSignIn | null = null;

export function onSessionExpired(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function waitForSignIn(): Promise<void> {
  if (pending) return pending.promise;

  let resolve: () => void = () => undefined;
  let reject: (error: ApiError) => void = () => undefined;
  const promise = new Promise<void>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  pending = { promise, resolve, reject };
  listeners.forEach((listener) => {
    listener();
  });
  return promise;
}

export function isWaitingForSignIn(): boolean {
  return pending !== null;
}

/** The user signed in again: retry every request that was waiting. */
export function resumeSession(): void {
  pending?.resolve();
  pending = null;
}

/** The user signed out instead: fail every request that was waiting. */
export function abandonSession(): void {
  pending?.reject(new ApiError(401, 'Your session has expired. Please sign in again.'));
  pending = null;
}

/**
 * The user this tab signed in as. localStorage is shared by all tabs, so another tab can replace
 * the token with another user's (or remove it); this tab must then stop sending requests.
 */
let tabUserId: number | null = null;

export function setTabUser(userId: number | null): void {
  tabUserId = userId;
}

/** Whether `token` (the stored one) no longer belongs to the user this tab works for. */
export function isSessionTakenOver(token: string | null): boolean {
  if (tabUserId === null) return false;
  return token === null || tokenUserId(token) !== tabUserId;
}
