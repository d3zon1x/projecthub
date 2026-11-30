import type { TextRange } from '../components/MarkdownEditor';

/** What a right-click in the editor opens. */
export type ContextMenuTarget =
  | { kind: 'native' }
  | { kind: 'selection' }
  /** The editor's menu for the cursor, which first moves to `position`. */
  | { kind: 'cursor'; position: number };

interface ContextMenuClick {
  shiftKey: boolean;
  selection: TextRange;
  /** The document position under the pointer, if the editor could tell. */
  clickPosition: number | null;
}

/**
 * Shift+right-click keeps the browser's menu. A click on the selection opens the menu for it; a click
 * elsewhere moves the cursor there, as the browser would, and opens the menu without a selection.
 */
export function contextMenuTarget({
  shiftKey,
  selection,
  clickPosition,
}: ContextMenuClick): ContextMenuTarget {
  if (shiftKey) return { kind: 'native' };
  const hasSelection = selection.from !== selection.to;
  const onSelection =
    clickPosition === null || (clickPosition >= selection.from && clickPosition <= selection.to);
  if (hasSelection && onSelection) return { kind: 'selection' };
  return { kind: 'cursor', position: clickPosition ?? selection.to };
}
