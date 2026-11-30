import {
  closestCenter,
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import type { PageSummary } from '@/api/types';
import { toast } from '@/components/toastStore';
import { pagePath, projectPath } from '@/lib/paths';

import { useActivePageId } from '../hooks/useActivePageId';
import { useExpandedPages } from '../hooks/useExpandedPages';
import { useExportPage } from '../hooks/useMarkdownFiles';
import { useCreatePage, useMovePage, useRenamePage, useTrashPage } from '../hooks/usePages';
import {
  ancestorsOf,
  buildTree,
  flattenTree,
  moveError,
  projectDrop,
  siblingIndex,
  siblingMove,
  siblingsOf,
  subtreeIds,
} from '../lib/tree';
import { MovePageDialog } from './MovePageDialog';
import { PageTreeRow, TREE_INDENT, type RowAction } from './PageTreeRow';

interface DragState {
  activeId: number;
  overId: number;
  offsetX: number;
}

interface PageTreeProps {
  projectId: number;
  pages: readonly PageSummary[];
}

export function PageTree({ projectId, pages }: PageTreeProps) {
  const navigate = useNavigate();
  const activePageId = useActivePageId();
  const { expanded, toggle, expand } = useExpandedPages(projectId);
  const createPage = useCreatePage(projectId);
  const renamePage = useRenamePage();
  const movePage = useMovePage(projectId);
  const trashPage = useTrashPage(projectId);
  const exportPage = useExportPage();
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [movingPage, setMovingPage] = useState<PageSummary | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  /** Read out by screen readers after a move. */
  const [announcement, setAnnouncement] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  /** The page whose link gets focus back after a keyboard move re-orders the list. */
  const refocusPageId = useRef<number | null>(null);

  useEffect(() => {
    if (refocusPageId.current === null) return;
    const link = listRef.current?.querySelector<HTMLElement>(
      `[data-page-id="${refocusPageId.current}"]`,
    );
    if (link && document.activeElement !== link) link.focus();
  });

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const tree = useMemo(() => buildTree(pages), [pages]);
  const rows = useMemo(
    () => flattenTree(tree, expanded, drag?.activeId ?? null),
    [tree, expanded, drag?.activeId],
  );
  const projection = drag
    ? projectDrop(rows, drag.activeId, drag.overId, drag.offsetX, TREE_INDENT)
    : null;

  // Show the open page: expand its ancestors once when it becomes active. Later the user may
  // collapse them again, so this must not run on every render or toggle.
  const expandedFor = useRef<number | null>(null);
  useEffect(() => {
    if (activePageId === null || expandedFor.current === activePageId) return;
    expandedFor.current = activePageId;
    expand(ancestorsOf(pages, activePageId).map((page) => page.id));
  }, [activePageId, pages, expand]);

  const handleAction = (page: PageSummary, action: RowAction) => {
    if (action === 'rename') setRenamingId(page.id);
    if (action === 'move') setMovingPage(page);
    if (action === 'export') exportPage.mutate(page.id);
    if (action === 'move-up' || action === 'move-down') {
      const direction = action === 'move-up' ? 'up' : 'down';
      const target = siblingMove(pages, page.id, direction);
      if (!target) {
        setAnnouncement(`“${page.title}” is already ${direction === 'up' ? 'first' : 'last'}.`);
        return;
      }
      refocusPageId.current = page.id;
      move(page.id, target.parentId, target.position);
    }
    if (action === 'add-child') {
      expand([page.id]);
      createPage.mutate(page.id, {
        onSuccess: (created) => {
          void navigate(pagePath(projectId, created.id), { state: { focusTitle: true } });
        },
      });
    }
    if (action === 'trash') {
      const leavesPage = activePageId !== null && subtreeIds(pages, page.id).has(activePageId);
      trashPage.mutate(page.id, {
        onSuccess: () => {
          if (leavesPage) void navigate(projectPath(projectId));
        },
      });
    }
  };

  const move = (pageId: number, parentId: number | null, position: number) => {
    const problem = moveError(pages, pageId, parentId);
    if (problem) {
      toast.error(problem);
      return;
    }
    if (parentId !== null) expand([parentId]);
    const page = pages.find((item) => item.id === pageId);
    const count = siblingsOf(pages, parentId, pageId).length + 1;
    const parent = pages.find((item) => item.id === parentId);
    const place =
      page?.parent_id === parentId ? '' : parent ? ` in “${parent.title}”` : ' at the top level';
    movePage.mutate(
      { pageId, parentId, position },
      {
        onSettled: () => {
          refocusPageId.current = null;
        },
        onSuccess: () => {
          setAnnouncement(
            `“${page?.title ?? 'Page'}” moved${place} to position ${Math.min(position, count - 1) + 1} of ${count}.`,
          );
        },
      },
    );
  };

  const handleDragStart = ({ active }: DragStartEvent) => {
    const id = Number(active.id);
    setDrag({ activeId: id, overId: id, offsetX: 0 });
  };
  const handleDragMove = ({ delta }: DragMoveEvent) => {
    setDrag((current) => current && { ...current, offsetX: delta.x });
  };
  const handleDragOver = ({ over }: DragOverEvent) => {
    if (over) setDrag((current) => current && { ...current, overId: Number(over.id) });
  };
  const handleDragEnd = ({ active }: DragEndEvent) => {
    const page = pages.find((item) => item.id === Number(active.id));
    setDrag(null);
    if (!page || !projection) return;
    const unchanged =
      projection.parentId === page.parent_id &&
      projection.position === siblingIndex(pages, page.id);
    if (!unchanged) move(page.id, projection.parentId, projection.position);
  };

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={() => {
          setDrag(null);
        }}
      >
        <SortableContext
          items={rows.map((row) => row.page.id)}
          strategy={verticalListSortingStrategy}
        >
          <ul ref={listRef} aria-label="Pages" className="flex flex-col gap-px">
            {rows.map((row) => (
              <PageTreeRow
                key={row.page.id}
                row={row}
                depth={drag?.activeId === row.page.id && projection ? projection.depth : row.depth}
                active={row.page.id === activePageId}
                expanded={expanded.has(row.page.id)}
                renaming={row.page.id === renamingId}
                canMoveUp={siblingMove(pages, row.page.id, 'up') !== null}
                canMoveDown={siblingMove(pages, row.page.id, 'down') !== null}
                onToggle={() => {
                  toggle(row.page.id);
                }}
                onAction={(action) => {
                  handleAction(row.page, action);
                }}
                onRename={(title) => {
                  setRenamingId(null);
                  renamePage.mutate({ page: row.page, title });
                }}
                onRenameCancel={() => {
                  setRenamingId(null);
                }}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {movingPage && (
        <MovePageDialog
          page={movingPage}
          pages={pages}
          onMove={(parentId, position) => {
            move(movingPage.id, parentId, position);
          }}
          onOpenChange={(open) => {
            if (!open) setMovingPage(null);
          }}
        />
      )}
    </>
  );
}
