import { createContext } from 'react';

/**
 * Inside a page opened through a share link there is no bearer token, so attachments are loaded
 * from the link's public URLs instead. The value turns an attachment id into that URL; `null`
 * (the default) means the signed-in workspace, where attachments are fetched with the token.
 */
export const PublicAttachmentUrlContext = createContext<((attachmentId: number) => string) | null>(
  null,
);
