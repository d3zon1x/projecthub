import { useNow } from '@/lib/useNow';

import type { AutosaveState } from '../lib/autosave';
import { countWords, formatSavedAgo } from '../lib/stats';
import type { CursorPosition } from './MarkdownEditor';

interface StatusBarProps {
  state: AutosaveState;
  content: string;
  cursor: CursorPosition;
}

export function StatusBar({ state, content, cursor }: StatusBarProps) {
  const now = useNow(1000);
  const words = countWords(content);

  return (
    <footer className="flex h-7 shrink-0 items-center justify-between gap-4 border-t border-border bg-sidebar px-3 font-mono text-xs text-text-faint">
      <span className="truncate">
        Saved {formatSavedAgo(state.savedAt, now)} · revision {state.revision} · {words}{' '}
        {words === 1 ? 'word' : 'words'}
      </span>
      <span className="shrink-0">
        Ln {cursor.line}, Col {cursor.column} · Markdown
      </span>
    </footer>
  );
}
