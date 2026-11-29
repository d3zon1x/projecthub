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
