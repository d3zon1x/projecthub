import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { errorMessage } from '@/api/ApiError';
import { http, upload } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { Attachment } from '@/api/types';
import { toast } from '@/components/toastStore';
import { saveBlob } from '@/lib/download';

export function useAttachments(pageId: number) {
  return useQuery({
    queryKey: queryKeys.attachments(pageId),
    queryFn: ({ signal }) => http.json<Attachment[]>(`/pages/${pageId}/attachments`, { signal }),
  });
}

interface UploadInput {
  file: File;
  onProgress?: (fraction: number) => void;
}

/** Upload a file prepared with `prepareUpload`; the list refreshes afterwards. */
export function useUploadAttachment(pageId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, onProgress }: UploadInput) => {
      const form = new FormData();
      form.append('file', file);
      return upload<Attachment>(`/pages/${pageId}/attachments`, form, { onProgress });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.attachments(pageId) }),
  });
}

export function useDeleteAttachment(pageId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (attachmentId: number) =>
      http.empty(`/attachments/${attachmentId}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.attachments(pageId) }),
  });
}

interface DownloadInput {
  attachmentId: number;
  filename: string;
}

/** Downloads need the bearer token, so the file is fetched first and then saved. */
export function useDownloadAttachment() {
  return useMutation({
    mutationFn: async ({ attachmentId, filename }: DownloadInput) => {
      saveBlob(await http.blob(`/attachments/${attachmentId}`), filename);
    },
    onError: (error) => {
      toast.error(errorMessage(error));
    },
  });
}
