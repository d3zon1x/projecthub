import { useMutation } from '@tanstack/react-query';

import { errorMessage } from '@/api/ApiError';
import { http } from '@/api/client';
import type { Page } from '@/api/types';
import { toast } from '@/components/toastStore';
import { saveBlob } from '@/lib/download';

import { useStorePage } from './usePages';

/** Download a page as a `.md` file named after its title. */
export function useExportPage() {
  return useMutation({
    mutationFn: async (pageId: number) => {
      const { blob, filename } = await http.file(`/pages/${pageId}/export`);
      saveBlob(blob, filename ?? 'page.md');
    },
    onError: (error) => {
      toast.error(errorMessage(error));
    },
  });
}

export interface PdfExport {
  pageId: number;
  includeSubpages: boolean;
}

/** Download a page (optionally with its subpages) as a PDF printed by the server. */
export function useExportPdf() {
  return useMutation({
    mutationFn: async ({ pageId, includeSubpages }: PdfExport) => {
      const { blob, filename } = await http.file(`/pages/${pageId}/export.pdf`, {
        query: { include_subpages: includeSubpages },
      });
      saveBlob(blob, filename ?? 'page.pdf');
    },
    onError: (error) => {
      toast.error(errorMessage(error));
    },
  });
}

/** Create a page from a `.md` file; the title comes from its first `# ` heading or the file name. */
export function useImportPage(projectId: number) {
  const storePage = useStorePage();
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return http.json<Page>(`/projects/${projectId}/pages/import`, { method: 'POST', body: form });
    },
    onSuccess: (page) => {
      storePage(page);
      toast.success(`“${page.title}” imported`);
    },
    onError: (error, file) => {
      toast.error(`${file.name}: ${errorMessage(error)}`);
    },
  });
}
