import type { ReactNode } from 'react';

import { useDownloadAttachment } from '../hooks/useAttachments';

interface AttachmentLinkProps {
  attachmentId: number;
  href: string;
  filename: string;
  children: ReactNode;
}

/** A link to an attached file: a plain link would open without the bearer token, so it downloads instead. */
export function AttachmentLink({ attachmentId, href, filename, children }: AttachmentLinkProps) {
  const download = useDownloadAttachment();
  return (
    <a
      href={href}
      aria-busy={download.isPending || undefined}
      onClick={(event) => {
        event.preventDefault();
        download.mutate({ attachmentId, filename });
      }}
    >
      {children}
    </a>
  );
}
