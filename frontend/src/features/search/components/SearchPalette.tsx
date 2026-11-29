import * as Dialog from '@radix-ui/react-dialog';
import { clsx } from 'clsx';
import { FileText, Search } from 'lucide-react';
import { useId, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';

import { errorMessage } from '@/api/ApiError';
import type { PageSearchResult } from '@/api/types';
import { Kbd } from '@/components/Kbd';
import { Spinner } from '@/components/Spinner';
import { pagePath } from '@/lib/paths';

import { useSearch } from '../hooks/useSearch';
import { Snippet } from './Snippet';

interface SearchPaletteProps {
  projectId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SearchPalette({ projectId, open, onOpenChange }: SearchPaletteProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[12vh] left-1/2 z-50 flex max-h-[70vh] w-[calc(100vw-32px)] max-w-xl -translate-x-1/2 flex-col overflow-hidden rounded-md border border-border-strong bg-raised shadow-float focus:outline-none"
        >
          <Dialog.Title className="sr-only">Search pages</Dialog.Title>
          {open && (
            <PaletteBody
              projectId={projectId}
              onClose={() => {
                onOpenChange(false);
              }}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PaletteBody({ projectId, onClose }: { projectId: number; onClose: () => void }) {
  const navigate = useNavigate();
  const listId = useId();
  const [input, setInput] = useState('');
  const [active, setActive] = useState(0);
  const search = useSearch(projectId, input);
  const results = search.query ? (search.data ?? []) : [];
  const activeIndex = Math.min(active, Math.max(results.length - 1, 0));

  const pick = (result: PageSearchResult) => {
    onClose();
    void navigate(pagePath(projectId, result.id));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((activeIndex + step + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const result = results[activeIndex];
      if (result) pick(result);
    }
  };

  const optionId = (index: number) => `${listId}-${index}`;
  const typing = input.trim() !== search.query;

  return (
    <>
      <div className="flex h-11 items-center gap-2 border-b border-border px-3">
        <Search aria-hidden className="size-4 shrink-0 text-text-faint" />
        <input
          role="combobox"
          aria-label="Search pages"
          aria-expanded={results.length > 0}
          aria-controls={listId}
          aria-activedescendant={results.length > 0 ? optionId(activeIndex) : undefined}
          aria-autocomplete="list"
          autoFocus
          placeholder="Search titles and text…"
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            setActive(0);
          }}
          onKeyDown={handleKeyDown}
          className="h-full min-w-0 flex-1 bg-transparent text-base text-text placeholder:text-text-faint focus-visible:outline-none"
        />
        {(search.isFetching || typing) && input.trim() && <Spinner label="Searching" />}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {!input.trim() && (
          <p className="px-2 py-3 text-sm text-text-faint">
            Type to search the titles and text of every page in this project.
          </p>
        )}
        {search.isError && (
          <p role="alert" className="px-2 py-3 text-sm text-danger">
            {errorMessage(search.error)}
          </p>
        )}
        {search.isSuccess && search.query && !typing && results.length === 0 && (
          <p className="px-2 py-3 text-sm text-text-muted">No pages match “{search.query}”.</p>
        )}
        <ul id={listId} role="listbox" aria-label="Search results">
          {results.map((result, index) => (
            <li
              key={result.id}
              id={optionId(index)}
              role="option"
              aria-selected={index === activeIndex}
              onMouseMove={() => {
                setActive(index);
              }}
              onClick={() => {
                pick(result);
              }}
              className={clsx(
                'flex cursor-pointer gap-2.5 rounded-sm px-2 py-2',
                index === activeIndex && 'bg-active',
              )}
            >
              <FileText aria-hidden className="mt-0.5 size-4 shrink-0 text-text-faint" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-text-strong">
                  {result.title || 'Untitled'}
                </p>
                {result.snippet && (
                  <p className="mt-0.5 line-clamp-2 text-sm text-text-muted">
                    <Snippet text={result.snippet} />
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>

      <footer className="flex items-center gap-3 border-t border-border px-3 py-1.5 text-xs text-text-faint">
        <span className="flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> to move
        </span>
        <span className="flex items-center gap-1">
          <Kbd>Enter</Kbd> to open
        </span>
        <span className="flex items-center gap-1">
          <Kbd>Esc</Kbd> to close
        </span>
      </footer>
    </>
  );
}
