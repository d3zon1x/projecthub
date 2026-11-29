import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Kbd } from '@/components/Kbd';
import { useCurrentProject } from '@/features/projects/hooks/useCurrentProject';
import { isModKey } from '@/lib/dom';
import { modKeyLabel } from '@/lib/platform';

import { SearchPalette } from './SearchPalette';

/** The sidebar's search field; also opens the palette with Ctrl+K / ⌘K from anywhere in the project. */
export function SearchButton() {
  const project = useCurrentProject();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isModKey(event) && !event.shiftKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
        className="flex h-8 w-full items-center gap-2 rounded-sm border border-border bg-bg px-2 text-text-faint hover:border-border-strong hover:text-text-muted"
      >
        <Search aria-hidden className="size-4" />
        <span className="flex-1 text-left text-base">Search</span>
        <span className="flex gap-0.5" aria-hidden>
          <Kbd>{modKeyLabel()}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
      <SearchPalette projectId={project.id} open={open} onOpenChange={setOpen} />
    </>
  );
}
