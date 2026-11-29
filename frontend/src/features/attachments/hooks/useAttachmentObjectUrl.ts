import { useEffect, useState } from 'react';

import { http } from '@/api/client';

import { ObjectUrlCache } from '../lib/objectUrlCache';

const cache = new ObjectUrlCache((id) => http.blob(`/attachments/${id}`));

type ObjectUrlState =
  { status: 'loading' } | { status: 'ready'; url: string } | { status: 'error' };

interface Loaded {
  id: number;
  url: string | null;
}

/** A `blob:` URL for an attachment, fetched with the bearer token and revoked when unused. */
export function useAttachmentObjectUrl(attachmentId: number): ObjectUrlState {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let active = true;
    cache.acquire(attachmentId).then(
      (url) => {
        if (active) setLoaded({ id: attachmentId, url });
      },
      () => {
        if (active) setLoaded({ id: attachmentId, url: null });
      },
    );
    return () => {
      active = false;
      cache.release(attachmentId);
    };
  }, [attachmentId]);

  if (loaded?.id !== attachmentId) return { status: 'loading' };
  return loaded.url === null ? { status: 'error' } : { status: 'ready', url: loaded.url };
}
