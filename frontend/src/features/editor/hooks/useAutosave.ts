import { useEffect, useState, useSyncExternalStore } from 'react';

import { http } from '@/api/client';
import type { Page } from '@/api/types';
import { useStorePage } from '@/features/pages/hooks/usePages';

import { AutosaveController } from '../lib/autosave';

/** Autosave for one page: PATCHes with `base_revision`, keeps the caches up to date. */
export function useAutosave(page: Page) {
  const storePage = useStorePage();
  const [controller] = useState(
    () =>
      new AutosaveController(
        async (draft, revision) => {
          const saved = await http.json<Page>(`/pages/${page.id}`, {
            method: 'PATCH',
            body: { title: draft.title, content_md: draft.content, base_revision: revision },
          });
          storePage(saved);
          return saved.revision;
        },
        { title: page.title, content: page.content_md },
        page.revision,
        Date.parse(page.updated_at),
      ),
  );
  const state = useSyncExternalStore(controller.subscribe, controller.getState);

  useEffect(() => {
    const warnBeforeClosing = (event: BeforeUnloadEvent) => {
      if (controller.hasUnsavedChanges()) event.preventDefault();
    };
    window.addEventListener('beforeunload', warnBeforeClosing);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeClosing);
      // Leaving the page (another page, another route) sends what is left instead of dropping it.
      controller.flush();
      controller.dispose();
    };
  }, [controller]);

  return { controller, state };
}
