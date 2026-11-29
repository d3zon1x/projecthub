import { ImageOff } from 'lucide-react';

import { useAttachmentObjectUrl } from '../hooks/useAttachmentObjectUrl';

interface AttachmentImageProps {
  attachmentId: number;
  alt: string;
  title?: string;
}

/** An image stored as an attachment: `<img>` cannot send the bearer token, so it is fetched first. */
export function AttachmentImage({ attachmentId, alt, title }: AttachmentImageProps) {
  const image = useAttachmentObjectUrl(attachmentId);

  if (image.status === 'ready') return <img src={image.url} alt={alt} title={title} />;
  if (image.status === 'error') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-sm border border-border px-2 py-1 text-sm text-text-muted">
        <ImageOff aria-hidden className="size-4" />
        {alt || 'Image'} could not be loaded
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label={alt ? `Loading ${alt}` : 'Loading image'}
      className="inline-block h-32 w-64 max-w-full animate-pulse rounded-sm bg-active align-middle"
    />
  );
}
