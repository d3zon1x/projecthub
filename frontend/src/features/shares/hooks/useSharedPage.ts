import { useMutation, useQuery } from '@tanstack/react-query';

import { errorMessage } from '@/api/ApiError';
import { http } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import type { SharedPage } from '@/api/types';
import { toast } from '@/components/toastStore';
import { saveBlob } from '@/lib/download';

/**
 * A page opened through a share link. The request carries no token (`auth: false`): the link is
 * the only credential, and whoever is signed in on this device does not matter.
 */
export function useSharedPage(token: string, pageId: number | null) {
  const base = `/public/shares/${encodeURIComponent(token)}`;
  return useQuery({
    queryKey: queryKeys.sharedPage(token, pageId),
    queryFn: ({ signal }) =>
      http.json<SharedPage>(pageId === null ? base : `${base}/pages/${pageId}`, {
        signal,
        auth: false,
      }),
  });
}

interface SharedPdfRequest {
  /** `null` for the shared page itself. */
  pageId: number | null;
  includeSubpages: boolean;
}

/** Download the page (and, when asked, its shared subpages) as a PDF, without signing in. */
export function useSharedPdf(token: string) {
  return useMutation({
    mutationFn: async ({ pageId, includeSubpages }: SharedPdfRequest) => {
      const { blob, filename } = await http.file(
        `/public/shares/${encodeURIComponent(token)}/export.pdf`,
        { query: { page_id: pageId, include_subpages: includeSubpages }, auth: false },
      );
      saveBlob(blob, filename ?? 'page.pdf');
    },
    onError: (error) => {
      toast.error(errorMessage(error));
    },
  });
}
