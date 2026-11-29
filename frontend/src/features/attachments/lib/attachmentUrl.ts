import { API_PREFIX } from '@/api/client';

const ATTACHMENT_PATH = /^\/api\/v1\/attachments\/([1-9]\d{0,9})$/;

/** The Markdown URL of an attachment, as inserted into pages. */
export function attachmentUrl(attachmentId: number): string {
  return `${API_PREFIX}/attachments/${attachmentId}`;
}

/** The attachment id if `url` points to this app's attachment endpoint, otherwise `null`. */
export function attachmentIdFromUrl(
  url: string | undefined,
  origin = window.location.origin,
): number | null {
  if (!url) return null;
  try {
    const parsed = new URL(url, origin);
    if (parsed.origin !== origin || parsed.search || parsed.hash) return null;
    const match = ATTACHMENT_PATH.exec(parsed.pathname);
    return match?.[1] ? Number(match[1]) : null;
  } catch {
    return null;
  }
}
