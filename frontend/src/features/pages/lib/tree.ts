/**
 * The page tree is built on the client from the flat list the API returns
 * (`parent_id` + `position`). Everything here is pure, so it is unit tested.
 */

export interface TreePage {
  id: number;
  parent_id: number | null;
  title: string;
  position: number;
}

export interface TreeNode<T extends TreePage> {
  page: T;
  children: TreeNode<T>[];
}

/** A visible row of the tree, in display order. */
export interface TreeRow<T extends TreePage> {
  page: T;
  depth: number;
  parentId: number | null;
  hasChildren: boolean;
}

function bySiblingOrder(a: TreePage, b: TreePage): number {
  return a.position - b.position || a.id - b.id;
}

/** Group the flat list into a forest; pages whose parent is missing become roots. */
export function buildTree<T extends TreePage>(pages: readonly T[]): TreeNode<T>[] {
  const ids = new Set(pages.map((page) => page.id));
  const children = new Map<number | null, T[]>();
  for (const page of pages) {
    const parentId = page.parent_id !== null && ids.has(page.parent_id) ? page.parent_id : null;
    const siblings = children.get(parentId) ?? [];
    siblings.push(page);
    children.set(parentId, siblings);
  }
  const visited = new Set<number>();
  const build = (parentId: number | null): TreeNode<T>[] =>
    (children.get(parentId) ?? [])
      .sort(bySiblingOrder)
      .filter((page) => !visited.has(page.id))
      .map((page) => {
        visited.add(page.id);
        return { page, children: build(page.id) };
      });
  return build(null);
}

/** Rows to display: children of collapsed pages, and of `hiddenId` (the page being dragged), are skipped. */
export function flattenTree<T extends TreePage>(
  nodes: readonly TreeNode<T>[],
  expanded: ReadonlySet<number>,
  hiddenId: number | null = null,
): TreeRow<T>[] {
  const rows: TreeRow<T>[] = [];
  const visit = (level: readonly TreeNode<T>[], depth: number, parentId: number | null) => {
    for (const node of level) {
      rows.push({ page: node.page, depth, parentId, hasChildren: node.children.length > 0 });
      if (expanded.has(node.page.id) && node.page.id !== hiddenId) {
        visit(node.children, depth + 1, node.page.id);
      }
    }
  };
  visit(nodes, 0, null);
  return rows;
}

/** Ids of the page and everything below it. */
export function subtreeIds(pages: readonly TreePage[], rootId: number): Set<number> {
  const result = new Set([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const page of pages) {
      if (page.parent_id !== null && result.has(page.parent_id) && !result.has(page.id)) {
        result.add(page.id);
        grew = true;
      }
    }
  }
  return result;
}

/** Ancestors of a page from the root down, without the page itself. */
export function ancestorsOf<T extends TreePage>(pages: readonly T[], pageId: number): T[] {
  const byId = new Map(pages.map((page) => [page.id, page]));
  const chain: T[] = [];
  const seen = new Set<number>([pageId]);
  let parentId = byId.get(pageId)?.parent_id ?? null;
  while (parentId !== null && !seen.has(parentId)) {
    const parent = byId.get(parentId);
    if (!parent) break;
    chain.unshift(parent);
    seen.add(parentId);
    parentId = parent.parent_id;
  }
  return chain;
}

/** Children of `parentId` in display order, optionally without one page (the one being moved). */
export function siblingsOf<T extends TreePage>(
  pages: readonly T[],
  parentId: number | null,
  excludeId: number | null = null,
): T[] {
  return pages
    .filter((page) => page.parent_id === parentId && page.id !== excludeId)
    .sort(bySiblingOrder);
}

/** Where "Move up" / "Move down" puts a page; `null` when it is already first or last. */
export function siblingMove(
  pages: readonly TreePage[],
  pageId: number,
  direction: 'up' | 'down',
): { parentId: number | null; position: number } | null {
  const page = pages.find((item) => item.id === pageId);
  if (!page) return null;
  const index = siblingIndex(pages, pageId);
  const position = direction === 'up' ? index - 1 : index + 1;
  const lastPosition = siblingsOf(pages, page.parent_id, pageId).length;
  if (position < 0 || position > lastPosition) return null;
  return { parentId: page.parent_id, position };
}

/** Index of a page among its siblings in display order. */
export function siblingIndex(pages: readonly TreePage[], pageId: number): number {
  const page = pages.find((item) => item.id === pageId);
  if (!page) return -1;
  return pages
    .filter((item) => item.parent_id === page.parent_id)
    .sort(bySiblingOrder)
    .findIndex((item) => item.id === pageId);
}

/** Why a move is not allowed, or `null` if it is. Mirrors the backend rule. */
export function moveError(
  pages: readonly TreePage[],
  pageId: number,
  parentId: number | null,
): string | null {
  if (parentId === null) return null;
  if (subtreeIds(pages, pageId).has(parentId)) {
    return 'A page cannot be moved into itself or its subpages.';
  }
  return null;
}

/** The list after moving a page, with positions renumbered like the backend does. */
export function applyMove<T extends TreePage>(
  pages: readonly T[],
  pageId: number,
  parentId: number | null,
  position: number,
): T[] {
  const moving = pages.find((page) => page.id === pageId);
  if (!moving) return [...pages];

  const newSiblings = siblingsOf(pages, parentId, pageId);
  const index = Math.min(Math.max(position, 0), newSiblings.length);
  newSiblings.splice(index, 0, { ...moving, parent_id: parentId });

  const updated = new Map<number, T>();
  const renumber = (siblings: T[]) => {
    siblings.forEach((page, order) => updated.set(page.id, { ...page, position: order }));
  };
  renumber(newSiblings);
  if (moving.parent_id !== parentId) renumber(siblingsOf(pages, moving.parent_id, pageId));

  return pages.map((page) => updated.get(page.id) ?? page);
}

export interface Projection {
  depth: number;
  parentId: number | null;
  /** Index among the new siblings, as `PATCH /pages/{id}/move` expects it. */
  position: number;
}

function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const result = [...items];
  const [item] = result.splice(from, 1);
  if (item !== undefined) result.splice(to, 0, item);
  return result;
}

/**
 * Where a dragged row would land: it takes the place of the row it is over, and dragging it
 * sideways by `indent` pixels changes its depth by one, within what the neighbours allow.
 */
export function projectDrop<T extends TreePage>(
  rows: readonly TreeRow<T>[],
  activeId: number,
  overId: number,
  offsetX: number,
  indent: number,
): Projection | null {
  const activeIndex = rows.findIndex((row) => row.page.id === activeId);
  const overIndex = rows.findIndex((row) => row.page.id === overId);
  const active = rows[activeIndex];
  if (!active || overIndex === -1) return null;

  const moved = moveItem(rows, activeIndex, overIndex);
  const previous = moved[overIndex - 1];
  const next = moved[overIndex + 1];
  const maxDepth = previous ? previous.depth + 1 : 0;
  const minDepth = next ? next.depth : 0;
  const wanted = active.depth + Math.round(offsetX / indent);
  const depth = Math.min(Math.max(wanted, minDepth), maxDepth);

  let parentId: number | null = null;
  if (depth > 0 && previous) {
    if (depth === previous.depth + 1) parentId = previous.page.id;
    else if (depth === previous.depth) parentId = previous.parentId;
    else {
      const sibling = moved
        .slice(0, overIndex)
        .reverse()
        .find((row) => row.depth === depth);
      parentId = sibling?.parentId ?? null;
    }
  }

  const position = moved
    .slice(0, overIndex)
    .filter((row) => row.depth === depth && row.parentId === parentId).length;
  return { depth, parentId, position };
}
