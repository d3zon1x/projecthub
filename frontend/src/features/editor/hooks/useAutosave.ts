import { useEffect, useState, useSyncExternalStore } from 'react';

import { authStorage } from '@/api/authStorage';
import { http } from '@/api/client';
import { isSessionTakenOver } from '@/api/session';
import type { Page } from '@/api/types';
import { useStorePage } from '@/features/pages/hooks/usePages';

import { AutosaveController } from '../lib/autosave';
import { createDraftBackup } from '../lib/draftBackup';

/** Autosave for one page: PATCHes with `base_revision`, keeps the caches and a local backup up to date. */
export function useAutosave(page: Page, userId: number) {
  const storePage = useStorePage();
  const [backup] = useState(() => createDraftBackup(userId, page.id));
  const [controller] = useState(
    () =>
      new AutosaveController({
        save: async (draft, revision) => {
          const saved = await http.json<Page>(`/pages/${page.id}`, {
            method: 'PATCH',
            body: { title: draft.title, content_md: draft.content, base_revision: revision },
          });
          storePage(saved);
          return saved.revision;
        },
        initial: { title: page.title, content: page.content_md },
        revision: page.revision,
        savedAt: Date.parse(page.updated_at),
        backup,
      }),
  );
  const state = useSyncExternalStore(controller.subscribe, controller.getState);

  useEffect(() => {
    const warnBeforeClosing = (event: BeforeUnloadEvent) => {
      // After another tab changed the account nothing can be saved here; the backup keeps the text.
      if (isSessionTakenOver(authStorage.getToken())) return;
      if (controller.hasUnsavedChanges()) event.preventDefault();
    };
    window.addEventListener('beforeunload', warnBeforeClosing);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeClosing);
      // Leaving the page sends what is left; if that fails, the local backup still has it.
      controller.flush();
      controller.dispose();
    };
  }, [controller]);

  return { controller, state, backup };
}
