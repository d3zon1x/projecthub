import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { PageSummary } from '@/api/types';
import { makePage, withContent } from '@/test/fixtures';
import { jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { PageTree } from './components/PageTree';
import { usePages } from './hooks/usePages';
import { applyMove } from './lib/tree';

/*
 * Guide (1)
 *   Setup (2)
 * Notes (3)
 */
const initialPages: PageSummary[] = [
  makePage(1, null, 0, 'Guide'),
  makePage(2, 1, 0, 'Setup'),
  makePage(3, null, 1, 'Notes', { revision: 4 }),
];

let serverPages: PageSummary[] = [];

const listPages = route('GET', '/api/v1/projects/1/pages', () => jsonResponse(200, serverPages));

function TreeFromCache() {
  const pages = usePages(1);
  return pages.data ? <PageTree projectId={1} pages={pages.data} /> : null;
}

function renderTree(path = '/projects/1/pages/3') {
  return renderApp(
    [
      { path: '/projects/1/pages/:pageId', element: <TreeFromCache /> },
      { path: '/projects/1', element: <TreeFromCache /> },
    ],
    { path },
  );
}

const rowTitles = () =>
  within(screen.getByRole('list', { name: 'Pages' }))
    .getAllByRole('link')
    .map((link) => link.textContent);

beforeEach(() => {
  signInAs('alice');
  serverPages = initialPages;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PageTree', () => {
  it('expands and collapses pages and remembers the choice', async () => {
    const user = userEvent.setup();
    mockApi(listPages);
    renderTree();

    expect(await screen.findByRole('link', { name: 'Notes' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(rowTitles()).toEqual(['Guide', 'Notes']);

    await user.click(screen.getByRole('button', { name: 'Expand Guide' }));

    expect(rowTitles()).toEqual(['Guide', 'Setup', 'Notes']);
    expect(localStorage.getItem('projecthub.expanded.1')).toBe('[1]');
  });

  it('opens the parents of the active page once, and lets the user collapse them again', async () => {
    const user = userEvent.setup();
    mockApi(listPages);
    renderTree('/projects/1/pages/2');

    expect(await screen.findByRole('link', { name: 'Setup' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(rowTitles()).toEqual(['Guide', 'Setup', 'Notes']);

    await user.click(screen.getByRole('button', { name: 'Collapse Guide' }));

    expect(rowTitles()).toEqual(['Guide', 'Notes']);
    expect(localStorage.getItem('projecthub.expanded.1')).toBe('[]');
  });

  it('moves a page with the Move dialog, where its own subtree is not offered', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      listPages,
      route('PATCH', '/api/v1/pages/1/move', () => {
        serverPages = applyMove(serverPages, 1, 3, 0);
        return jsonResponse(200, withContent(makePage(1, 3, 0, 'Guide')));
      }),
    );
    renderTree();

    await user.click(await screen.findByRole('button', { name: 'Actions for Guide' }));
    await user.click(screen.getByRole('menuitem', { name: 'Move to…' }));
    const dialog = screen.getByRole('dialog', { name: 'Move “Guide”' });

    expect(within(dialog).getByRole('radio', { name: 'Top level' })).toBeChecked();
    expect(within(dialog).getByRole('radio', { name: 'Guide' })).toBeDisabled();
    expect(within(dialog).getByRole('radio', { name: 'Setup' })).toBeDisabled();

    await user.click(within(dialog).getByRole('radio', { name: 'Notes' }));
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));

    await waitFor(() => {
      expect(rowTitles()).toEqual(['Notes', 'Guide']);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/pages/1/move',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ parent_id: 3, position: 0 }),
      }),
    );
  });

  it('rolls the tree back and shows the error when the server rejects a move', async () => {
    const user = userEvent.setup();
    mockApi(
      listPages,
      route('PATCH', '/api/v1/pages/3/move', () =>
        jsonResponse(400, { detail: 'A page cannot be moved into itself or its descendants' }),
      ),
    );
    renderTree();

    await user.click(await screen.findByRole('button', { name: 'Actions for Notes' }));
    await user.click(screen.getByRole('menuitem', { name: 'Move to…' }));
    await user.click(screen.getByRole('radio', { name: 'Setup' }));
    await user.click(screen.getByRole('button', { name: 'Move' }));

    expect(
      await screen.findByText('A page cannot be moved into itself or its descendants'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(rowTitles()).toEqual(['Guide', 'Notes']);
    });
  });

  it('renames inline with F2 and reapplies the title after a revision conflict', async () => {
    const user = userEvent.setup();
    const revisions: number[] = [];
    mockApi(
      listPages,
      route('PATCH', '/api/v1/pages/3', (body) => {
        const { base_revision } = body as { base_revision: number };
        revisions.push(base_revision);
        return base_revision === 6
          ? jsonResponse(200, withContent(makePage(3, null, 1, 'Meeting notes', { revision: 7 })))
          : jsonResponse(409, { detail: 'Revision conflict', current_revision: 6 });
      }),
    );
    renderTree();

    (await screen.findByRole('link', { name: 'Notes' })).focus();
    await user.keyboard('{F2}');
    const input = screen.getByRole('textbox', { name: 'Page title' });
    await user.clear(input);
    await user.type(input, 'Meeting notes{Enter}');

    expect(await screen.findByRole('link', { name: 'Meeting notes' })).toBeInTheDocument();
    expect(revisions).toEqual([4, 6]);
  });

  it('reorders with Alt+Arrow keys, keeps focus and announces the new position', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      listPages,
      route('PATCH', '/api/v1/pages/1/move', () => {
        serverPages = applyMove(serverPages, 1, null, 1);
        return jsonResponse(200, withContent(makePage(1, null, 1, 'Guide')));
      }),
    );
    renderTree();

    const guide = await screen.findByRole('link', { name: 'Guide' });
    guide.focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');

    await waitFor(() => {
      expect(rowTitles()).toEqual(['Notes', 'Guide']);
    });
    expect(screen.getByRole('link', { name: 'Guide' })).toHaveFocus();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/pages/1/move',
      expect.objectContaining({ body: JSON.stringify({ parent_id: null, position: 1 }) }),
    );
    expect(await screen.findByText('“Guide” moved to position 2 of 2.')).toBeInTheDocument();

    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    const moves = fetchMock.mock.calls.filter(([url]) => url === '/api/v1/pages/1/move');
    expect(moves).toHaveLength(1);
    expect(screen.getByText('“Guide” is already last.')).toBeInTheDocument();
  });

  it('offers Move up and Move down in the menu, disabled at the ends', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      listPages,
      route('PATCH', '/api/v1/pages/3/move', () => {
        serverPages = applyMove(serverPages, 3, null, 0);
        return jsonResponse(200, withContent(makePage(3, null, 0, 'Notes')));
      }),
    );
    renderTree();

    await user.click(await screen.findByRole('button', { name: 'Actions for Notes' }));
    expect(screen.getByRole('menuitem', { name: 'Move down' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.click(screen.getByRole('menuitem', { name: 'Move up' }));

    await waitFor(() => {
      expect(rowTitles()).toEqual(['Notes', 'Guide']);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/pages/3/move',
      expect.objectContaining({ body: JSON.stringify({ parent_id: null, position: 0 }) }),
    );
  });

  it('lets the Move dialog choose the position among the new siblings', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      listPages,
      route('PATCH', '/api/v1/pages/3/move', () => {
        serverPages = applyMove(serverPages, 3, 1, 0);
        return jsonResponse(200, withContent(makePage(3, 1, 0, 'Notes')));
      }),
    );
    renderTree();

    await user.click(await screen.findByRole('button', { name: 'Actions for Notes' }));
    await user.click(screen.getByRole('menuitem', { name: 'Move to…' }));
    const dialog = screen.getByRole('dialog', { name: 'Move “Notes”' });
    await user.click(within(dialog).getByRole('radio', { name: 'Guide' }));

    const position = within(dialog).getByRole('combobox', { name: 'Position' });
    expect(position).toHaveDisplayValue('After “Setup” (last)');
    await user.selectOptions(position, 'At the top');
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/pages/3/move',
      expect.objectContaining({ body: JSON.stringify({ parent_id: 1, position: 0 }) }),
    );
  });

  it('cancels renaming with Escape without calling the API', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(listPages);
    renderTree();

    (await screen.findByRole('link', { name: 'Notes' })).focus();
    await user.keyboard('{F2}');
    await user.type(screen.getByRole('textbox', { name: 'Page title' }), ' draft{Escape}');

    expect(screen.getByRole('link', { name: 'Notes' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith(
      '/api/v1/pages/3',
      expect.objectContaining({ method: 'PATCH' }),
    );
  });
});
