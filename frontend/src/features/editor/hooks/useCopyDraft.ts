import { toast } from '@/components/toastStore';

import type { Draft } from '../lib/autosave';

/** The draft as one Markdown text, so the title is not lost when the text is pasted elsewhere. */
export function draftAsMarkdown(draft: Draft): string {
  return `# ${draft.title}\n\n${draft.content}`;
}

/** Copies the unsaved draft to the clipboard, the last resort when saving is impossible. */
export function useCopyDraft(getDraft: () => Draft) {
  return async () => {
    try {
      await navigator.clipboard.writeText(draftAsMarkdown(getDraft()));
      toast.success('Your text is copied to the clipboard');
    } catch {
      toast.error('Copying failed. Select the text in the editor and copy it by hand.');
    }
  };
}
