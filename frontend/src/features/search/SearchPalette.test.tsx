import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { PageSearchResult } from '@/api/types';
import { makePage } from '@/test/fixtures';
import { jsonResponse, mockApi, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { SearchPalette } from './components/SearchPalette';

function result(id: number, title: string, snippet: string): PageSearchResult {
  return { ...makePage(id, null, 0, title), snippet };
}

const results = [
  result(4, 'Docker setup', 'run **docker** compose up'),
  result(9, 'Deploy', 'push the **docker** image'),
];

function renderPalette() {
  return renderApp(
    [
      { path: '/', element: <SearchPalette projectId={1} open onOpenChange={() => undefined} /> },
      { path: '/projects/1/pages/:pageId', element: <p>Opened page</p> },
    ],
    { path: '/' },
  );
}

beforeEach(() => {
  signInAs('alice');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SearchPalette', () => {
  it('debounces typing into one request and shows highlighted snippets', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi((request) =>
      request.url.startsWith('/api/v1/projects/1/pages?') ? jsonResponse(200, results) : undefined,
    );
    renderPalette();

    await user.type(screen.getByRole('combobox', { name: 'Search pages' }), 'docker');

    const list = screen.getByRole('listbox', { name: 'Search results' });
    expect(await within(list).findByText('Docker setup')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/projects/1/pages?q=docker&limit=20');
    expect(within(list).getAllByText('docker', { selector: 'mark' })).toHaveLength(2);
  });

  it('moves through results with the arrow keys and opens one with Enter', async () => {
    const user = userEvent.setup();
    mockApi(() => jsonResponse(200, results));
    const { router } = renderPalette();

    const input = screen.getByRole('combobox');
    await user.type(input, 'docker');
    const options = await screen.findAllByRole('option');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowDown}');
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
    expect(input.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[1]?.id);

    await user.keyboard('{ArrowDown}');
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowUp}{Enter}');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/projects/1/pages/9');
    });
  });

  it('says so when nothing matches', async () => {
    const user = userEvent.setup();
    mockApi(() => jsonResponse(200, []));
    renderPalette();

    await user.type(screen.getByRole('combobox'), 'zebra');

    expect(await screen.findByText('No pages match “zebra”.')).toBeInTheDocument();
  });
});
