import {
  ancestorsOf,
  applyMove,
  buildTree,
  flattenTree,
  moveError,
  projectDrop,
  siblingIndex,
  siblingMove,
  siblingsOf,
  subtreeIds,
  type TreePage,
} from './tree';

function page(
  id: number,
  parent_id: number | null,
  position: number,
  title = `Page ${id}`,
): TreePage {
  return { id, parent_id, position, title };
}

/*
 * 1 Guide
 *   2 Setup
 *     4 Docker
 *   3 Architecture
 * 5 Notes
 */
const pages = [
  page(5, null, 1, 'Notes'),
  page(3, 1, 1, 'Architecture'),
  page(1, null, 0, 'Guide'),
  page(4, 2, 0, 'Docker'),
  page(2, 1, 0, 'Setup'),
];

const ids = (rows: { page: TreePage }[]) => rows.map((row) => row.page.id);
const all = new Set([1, 2, 3, 4, 5]);

describe('buildTree and flattenTree', () => {
  it('orders siblings by position and nests children', () => {
    const tree = buildTree(pages);

    expect(tree.map((node) => node.page.id)).toEqual([1, 5]);
    expect(tree[0]?.children.map((node) => node.page.id)).toEqual([2, 3]);
    expect(ids(flattenTree(tree, all))).toEqual([1, 2, 4, 3, 5]);
  });

  it('skips children of collapsed pages and of the hidden (dragged) page', () => {
    const tree = buildTree(pages);

    expect(ids(flattenTree(tree, new Set([1])))).toEqual([1, 2, 3, 5]);
    expect(ids(flattenTree(tree, all, 1))).toEqual([1, 5]);
  });

  it('records depth, parent and whether a row has children', () => {
    const rows = flattenTree(buildTree(pages), all);

    expect(rows.find((row) => row.page.id === 4)).toMatchObject({
      depth: 2,
      parentId: 2,
      hasChildren: false,
    });
    expect(rows.find((row) => row.page.id === 2)).toMatchObject({
      depth: 1,
      parentId: 1,
      hasChildren: true,
    });
  });

  it('turns pages with a missing parent into roots and survives cycles', () => {
    const broken = [page(1, 99, 0), page(2, 3, 0), page(3, 2, 0)];

    expect(buildTree(broken).map((node) => node.page.id)).toEqual([1]);
  });
});

describe('subtreeIds and ancestorsOf', () => {
  it('collects a page with all its descendants', () => {
    expect(subtreeIds(pages, 1)).toEqual(new Set([1, 2, 3, 4]));
    expect(subtreeIds(pages, 5)).toEqual(new Set([5]));
  });

  it('lists ancestors from the root down', () => {
    expect(ancestorsOf(pages, 4).map((item) => item.title)).toEqual(['Guide', 'Setup']);
    expect(ancestorsOf(pages, 1)).toEqual([]);
  });
});

describe('siblingIndex', () => {
  it('counts the display order, not the stored position', () => {
    const withGap = [page(1, null, 0), page(2, null, 7)];
    expect(siblingIndex(withGap, 2)).toBe(1);
    expect(siblingIndex(pages, 3)).toBe(1);
    expect(siblingIndex(pages, 99)).toBe(-1);
  });
});

describe('siblingMove', () => {
  it('moves a page one place up or down among its siblings', () => {
    expect(siblingMove(pages, 3, 'up')).toEqual({ parentId: 1, position: 0 });
    expect(siblingMove(pages, 2, 'down')).toEqual({ parentId: 1, position: 1 });
    expect(siblingMove(pages, 1, 'down')).toEqual({ parentId: null, position: 1 });
  });

  it('returns null at the ends and for unknown pages', () => {
    expect(siblingMove(pages, 2, 'up')).toBeNull();
    expect(siblingMove(pages, 3, 'down')).toBeNull();
    expect(siblingMove(pages, 4, 'down')).toBeNull();
    expect(siblingMove(pages, 99, 'up')).toBeNull();
  });
});

describe('siblingsOf', () => {
  it('lists the children of a parent in display order, without the excluded page', () => {
    expect(siblingsOf(pages, 1).map((item) => item.id)).toEqual([2, 3]);
    expect(siblingsOf(pages, null, 1).map((item) => item.id)).toEqual([5]);
  });
});

describe('moveError', () => {
  it('blocks moving a page into itself or a descendant', () => {
    expect(moveError(pages, 1, 1)).toMatch(/cannot be moved/);
    expect(moveError(pages, 1, 4)).toMatch(/cannot be moved/);
  });

  it('allows moving to the root, a sibling or an ancestor', () => {
    expect(moveError(pages, 4, null)).toBeNull();
    expect(moveError(pages, 4, 3)).toBeNull();
    expect(moveError(pages, 4, 1)).toBeNull();
  });
});

describe('applyMove', () => {
  it('renumbers the old and the new siblings', () => {
    const moved = applyMove(pages, 2, null, 1);
    const at = (id: number) => moved.find((item) => item.id === id);

    expect(at(2)).toMatchObject({ parent_id: null, position: 1 });
    expect(at(1)?.position).toBe(0);
    expect(at(5)?.position).toBe(2);
    expect(at(3)?.position).toBe(0);
  });

  it('clamps large positions to the end, like the API', () => {
    const moved = applyMove(pages, 1, null, 50);
    expect(ids(flattenTree(buildTree(moved), new Set()))).toEqual([5, 1]);
  });
});

describe('projectDrop', () => {
  const rows = flattenTree(buildTree(pages), all);

  it('keeps the depth when dropped straight down among siblings', () => {
    expect(projectDrop(rows, 2, 3, 0, 16)).toEqual({ depth: 1, parentId: 1, position: 1 });
  });

  it('nests under the previous row when dragged to the right', () => {
    expect(projectDrop(rows, 3, 3, 16, 16)).toEqual({ depth: 2, parentId: 2, position: 1 });
  });

  it('moves out to the root when dragged to the left', () => {
    expect(projectDrop(rows, 3, 3, -40, 16)).toEqual({ depth: 0, parentId: null, position: 1 });
  });

  it('never goes deeper than one level below the previous row', () => {
    expect(projectDrop(rows, 5, 5, 200, 16)).toEqual({ depth: 2, parentId: 3, position: 0 });
  });

  it('places the first row at the root', () => {
    expect(projectDrop(rows, 5, 1, 0, 16)).toEqual({ depth: 0, parentId: null, position: 0 });
  });
});
