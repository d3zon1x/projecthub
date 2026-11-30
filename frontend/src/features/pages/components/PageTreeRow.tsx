import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { clsx } from 'clsx';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  FileDown,
  FileText,
  FolderInput,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router';

import type { PageSummary } from '@/api/types';
import { IconButton } from '@/components/IconButton';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/Menu';
import { pagePath } from '@/lib/paths';

import type { TreeRow } from '../lib/tree';
import { RenameInput } from './RenameInput';

export const TREE_INDENT = 16;
/** Same as the drag sensor's activation distance. */
const DRAG_DISTANCE = 6;

export type RowAction =
  'add-child' | 'rename' | 'move' | 'move-up' | 'move-down' | 'export' | 'trash';

interface PageTreeRowProps {
  row: TreeRow<PageSummary>;
  /** Depth to draw at; differs from `row.depth` while the row is dragged sideways. */
  depth: number;
  active: boolean;
  expanded: boolean;
  renaming: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onToggle: () => void;
  onAction: (action: RowAction) => void;
  onRename: (title: string) => void;
  onRenameCancel: () => void;
}

export function PageTreeRow({
  row,
  depth,
  active,
  expanded,
  renaming,
  canMoveUp,
  canMoveDown,
  onToggle,
  onAction,
  onRename,
  onRenameCancel,
}: PageTreeRowProps) {
  const { page } = row;
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({
    id: page.id,
    disabled: renaming,
  });
  const title = page.title || 'Untitled';
  const pointerStart = useRef({ x: 0, y: 0 });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={clsx('relative', isDragging && 'z-10 opacity-70')}
    >
      <div
        style={{ paddingLeft: 4 + depth * TREE_INDENT }}
        className={clsx(
          'group flex h-7 items-center gap-0.5 rounded-sm pr-1',
          active ? 'bg-active text-text-strong' : 'text-text-muted hover:bg-hover hover:text-text',
          isDragging && 'outline-1 outline-accent',
        )}
      >
        {row.hasChildren ? (
          <button
            type="button"
            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${title}`}
            aria-expanded={expanded}
            onClick={onToggle}
            className="flex size-5 shrink-0 items-center justify-center rounded-sm text-text-faint hover:bg-active hover:text-text"
          >
            <ChevronRight
              aria-hidden
              className={clsx('size-3.5 transition-transform', expanded && 'rotate-90')}
            />
          </button>
        ) : (
          <span aria-hidden className="flex size-5 shrink-0 items-center justify-center">
            <FileText className="size-3.5 text-text-faint" />
          </span>
        )}

        {renaming ? (
          <RenameInput initialTitle={page.title} onSubmit={onRename} onCancel={onRenameCancel} />
        ) : (
          <Link
            to={pagePath(page.project_id, page.id)}
            aria-current={active ? 'page' : undefined}
            draggable={false}
            onPointerDownCapture={(event) => {
              pointerStart.current = { x: event.clientX, y: event.clientY };
            }}
            onClick={(event) => {
              // The pointer-up that ends a drag also clicks the link; that click must not navigate.
              // Keyboard activation (detail 0) always navigates.
              if (event.detail === 0) return;
              const moved = Math.hypot(
                event.clientX - pointerStart.current.x,
                event.clientY - pointerStart.current.y,
              );
              if (moved >= DRAG_DISTANCE) event.preventDefault();
            }}
            onDoubleClick={() => {
              onAction('rename');
            }}
            data-page-id={page.id}
            aria-keyshortcuts="F2 Alt+ArrowUp Alt+ArrowDown"
            onKeyDown={(event) => {
              if (event.key === 'F2') {
                event.preventDefault();
                onAction('rename');
              } else if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
                event.preventDefault();
                onAction(event.key === 'ArrowUp' ? 'move-up' : 'move-down');
              }
            }}
            {...listeners}
            className="min-w-0 flex-1 truncate rounded-sm px-1 py-0.5 text-base"
          >
            {title}
          </Link>
        )}

        {!renaming && (
          <div className="flex opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-[[data-state=open]]:opacity-100">
            <IconButton
              icon={Plus}
              label={`Add a subpage to ${title}`}
              size="sm"
              onClick={() => {
                onAction('add-child');
              }}
            />
            <Menu>
              <MenuTrigger
                aria-label={`Actions for ${title}`}
                className="flex size-6 items-center justify-center rounded-sm text-text-muted hover:bg-active hover:text-text"
              >
                <MoreHorizontal aria-hidden className="size-3.5" />
              </MenuTrigger>
              <MenuContent>
                <MenuItem
                  icon={Pencil}
                  onSelect={() => {
                    onAction('rename');
                  }}
                >
                  Rename
                </MenuItem>
                <MenuItem
                  icon={ArrowUp}
                  disabled={!canMoveUp}
                  onSelect={() => {
                    onAction('move-up');
                  }}
                >
                  Move up
                </MenuItem>
                <MenuItem
                  icon={ArrowDown}
                  disabled={!canMoveDown}
                  onSelect={() => {
                    onAction('move-down');
                  }}
                >
                  Move down
                </MenuItem>
                <MenuItem
                  icon={FolderInput}
                  onSelect={() => {
                    onAction('move');
                  }}
                >
                  Move to…
                </MenuItem>
                <MenuItem
                  icon={FileDown}
                  onSelect={() => {
                    onAction('export');
                  }}
                >
                  Export .md
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  icon={Trash2}
                  tone="danger"
                  onSelect={() => {
                    onAction('trash');
                  }}
                >
                  Move to trash
                </MenuItem>
              </MenuContent>
            </Menu>
          </div>
        )}
      </div>
    </li>
  );
}
