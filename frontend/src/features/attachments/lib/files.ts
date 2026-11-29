/** Upload rules mirrored from the backend (`services/file_types.py`). */
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
};

export const ACCEPTED_EXTENSIONS = Object.keys(CONTENT_TYPES).map((extension) => `.${extension}`);

function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot === -1 ? '' : filename.slice(dot + 1).toLowerCase();
}

/**
 * The file as the backend expects it: browsers often leave the type of `.md` files empty, but the
 * server requires the declared type to match the extension, so it is set from the extension.
 * Returns `null` for types the server does not accept.
 */
export function prepareUpload(file: File): File | null {
  const contentType = CONTENT_TYPES[extensionOf(file.name)];
  if (!contentType) return null;
  return file.type === contentType ? file : new File([file], file.name, { type: contentType });
}

export function isImage(contentType: string): boolean {
  return contentType.startsWith('image/');
}

/** "820 B", "14.2 KB", "3.1 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit] ?? 'GB'}`;
}

/** Characters that would end the link text early are escaped. */
function escapeLinkText(text: string): string {
  return text.replace(/[\\[\]]/g, (char) => `\\${char}`);
}

/** Markdown that shows an image inline or links to any other file. */
export function attachmentMarkdown(
  attachment: { filename: string; content_type: string },
  url: string,
): string {
  const text = escapeLinkText(attachment.filename);
  return isImage(attachment.content_type) ? `![${text}](${url})` : `[${text}](${url})`;
}
