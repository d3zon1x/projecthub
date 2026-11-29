/**
 * The file name from a `Content-Disposition` header. The backend sends an ASCII `filename` and the
 * exact UTF-8 name as `filename*` (RFC 6266); the UTF-8 one is preferred.
 */
export function filenameFromContentDisposition(header: string | null): string | null {
  if (!header) return null;
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded.trim());
    } catch {
      // Malformed percent-encoding: fall back to the plain name.
    }
  }
  const plain =
    /filename\s*=\s*"([^"]*)"/i.exec(header)?.[1] ?? /filename\s*=\s*([^;]+)/i.exec(header)?.[1];
  const name = plain?.trim() ?? '';
  return name.length > 0 ? name : null;
}
