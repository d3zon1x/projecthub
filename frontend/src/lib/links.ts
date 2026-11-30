/**
 * Whether a link leaves the app: an http(s) URL on another origin. The URL is resolved the way the
 * browser does, so protocol-relative links (`//host/path`, and `/\host/path`, which browsers read the
 * same way) count as external, while paths, `#` anchors and `mailto:` links do not.
 */
export function isExternalLink(href: string | undefined, origin = window.location.origin): boolean {
  if (!href) return false;
  try {
    const url = new URL(href, origin);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== origin;
  } catch {
    return false;
  }
}
