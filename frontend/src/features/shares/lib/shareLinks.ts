import { API_PREFIX } from '@/api/client';

/** Where a share link opens in the app; subpages of a shared page have their own path. */
export function sharedPagePath(token: string, pageId?: number): string {
  const base = `/s/${encodeURIComponent(token)}`;
  return pageId === undefined ? base : `${base}/${pageId}`;
}

/** The full link to hand out. */
export function shareUrl(token: string, origin = window.location.origin): string {
  return `${origin}${sharedPagePath(token)}`;
}

/** An attachment of a shared page, readable without signing in. */
export function sharedAttachmentUrl(token: string, attachmentId: number): string {
  return `${API_PREFIX}/public/shares/${encodeURIComponent(token)}/attachments/${attachmentId}`;
}

export type ExpiryChoice = 'never' | '1' | '7' | '30';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The `expires_at` to send for a choice of "never" or a number of days from now. */
export function expiresAt(choice: ExpiryChoice, now: number = Date.now()): string | null {
  return choice === 'never' ? null : new Date(now + Number(choice) * DAY_MS).toISOString();
}
