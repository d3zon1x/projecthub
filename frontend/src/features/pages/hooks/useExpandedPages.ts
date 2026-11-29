import { useCallback, useState } from 'react';

import { readStored, writeStored } from '@/lib/localStore';

function isIdList(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'number');
}

/** Which pages are expanded in the tree, remembered per project in localStorage. */
export function useExpandedPages(projectId: number) {
  const storageKey = `projecthub.expanded.${projectId}`;
  const [expanded, setExpanded] = useState(() => new Set(readStored(storageKey, isIdList, [])));

  const update = useCallback(
    (change: (next: Set<number>) => void) => {
      setExpanded((current) => {
        const next = new Set(current);
        change(next);
        writeStored(storageKey, [...next]);
        return next;
      });
    },
    [storageKey],
  );

  const toggle = useCallback(
    (pageId: number) => {
      update((next) => {
        if (!next.delete(pageId)) next.add(pageId);
      });
    },
    [update],
  );

  const expand = useCallback(
    (pageIds: readonly number[]) => {
      if (pageIds.every((id) => expanded.has(id))) return;
      update((next) => {
        pageIds.forEach((id) => next.add(id));
      });
    },
    [expanded, update],
  );

  return { expanded, toggle, expand };
}
