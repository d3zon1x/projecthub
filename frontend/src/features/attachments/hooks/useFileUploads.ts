import { useState } from 'react';

import { errorMessage } from '@/api/ApiError';
import type { Attachment } from '@/api/types';

import { ACCEPTED_EXTENSIONS, prepareUpload } from '../lib/files';
import { useUploadAttachment } from './useAttachments';

export interface UploadItem {
  id: number;
  name: string;
  /** 0–1 */
  progress: number;
  error: string | null;
}

interface UploadCallbacks {
  /** The upload is accepted and about to start. */
  onStart?: (item: UploadItem) => void;
  onDone?: (item: UploadItem, attachment: Attachment) => void;
  onFail?: (item: UploadItem) => void;
}

let nextUploadId = 1;

/** Uploads several files at once and keeps their progress and errors for display. */
export function useFileUploads(pageId: number) {
  const uploadAttachment = useUploadAttachment(pageId);
  const [items, setItems] = useState<UploadItem[]>([]);

  const patch = (id: number, change: Partial<UploadItem>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...change } : item)));
  };

  const dismiss = (id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  };

  const uploadFiles = (files: readonly File[], callbacks: UploadCallbacks = {}) => {
    for (const original of files) {
      const item: UploadItem = {
        id: nextUploadId++,
        name: original.name,
        progress: 0,
        error: null,
      };
      const file = prepareUpload(original);
      if (!file) {
        setItems((current) => [
          ...current,
          {
            ...item,
            error: `Not a supported file type. Allowed: ${ACCEPTED_EXTENSIONS.join(', ')}`,
          },
        ]);
        continue;
      }
      setItems((current) => [...current, item]);
      callbacks.onStart?.(item);
      // mutateAsync: with several uploads in flight, per-call `mutate` callbacks fire only for the last.
      uploadAttachment
        .mutateAsync({
          file,
          onProgress: (progress) => {
            patch(item.id, { progress });
          },
        })
        .then(
          (attachment) => {
            dismiss(item.id);
            callbacks.onDone?.(item, attachment);
          },
          (error: unknown) => {
            patch(item.id, { error: errorMessage(error) });
            callbacks.onFail?.(item);
          },
        );
    }
  };

  return { items, uploadFiles, dismiss };
}
