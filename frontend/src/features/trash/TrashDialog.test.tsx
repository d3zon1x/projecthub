import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { TrashedPage } from '@/api/types';
import { makePage, withContent } from '@/test/fixtures';
import { jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { TrashDialog } from './components/TrashDialog';

function trashed(id: number, title: string, parentId: number | null = null): TrashedPage {
  return { ...makePage(id, parentId, 0, title), deleted_at: '2026-11-29T10:00:00Z' };
}

let trash: TrashedPage[] = [];
const listTrash = route('GET', '/api/v1/projects/1/trash', () => jsonResponse(200, trash));

function renderTrash() {
  return renderApp([
    { path: '/', element: <TrashDialog projectId={1} open onOpenChange={() => undefined} /> },
  ]);
}

beforeEach(() => {
  signInAs('alice');
  trash = [trashed(5, 'Old notes'), trashed(6, 'Child draft', 99)];
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TrashDialog', () => {
  it('restores a page and says when it went to the top level', async () => {
    const user = userEvent.setup();
    mockApi(
      listTrash,
      route('POST', '/api/v1/pages/6/restore', () => {
        trash = trash.filter((page) => page.id !== 6);
        return jsonResponse(200, withContent(makePage(6, null, 0, 'Child draft')));
      }),
    );
    renderTrash();

    const list = await screen.findByRole('list', { name: 'Pages in the trash' });
    const row = within(list).getByText('Child draft').closest('li');
    expect(row).not.toBeNull();
    await user.click(within(row as HTMLElement).getByRole('button', { name: 'Restore' }));

    expect(
      await screen.findByText(
        '“Child draft” restored at the top level, because its parent is still in the trash',
      ),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(within(list).queryByText('Child draft')).not.toBeInTheDocument();
    });
  });

  it('deletes a page for good only after confirmation', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      listTrash,
      route('DELETE', '/api/v1/pages/5/permanent', () => {
        trash = trash.filter((page) => page.id !== 5);
        return jsonResponse(204, null);
      }),
    );
    renderTrash();

    await user.click(await screen.findByRole('button', { name: 'Delete Old notes for good' }));
    const confirm = screen.getByRole('dialog', { name: 'Delete for good?' });
    expect(fetchMock).not.toHaveBeenCalledWith('/api/v1/pages/5/permanent', expect.anything());

    await user.click(within(confirm).getByRole('button', { name: 'Delete for good' }));

    expect(await screen.findByText('“Old notes” deleted for good')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/pages/5/permanent',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('shows an empty state', async () => {
    trash = [];
    mockApi(listTrash);
    renderTrash();

    expect(await screen.findByText('The trash is empty')).toBeInTheDocument();
  });
});
