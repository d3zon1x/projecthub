import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { PageVersion, PageVersionSummary } from '@/api/types';
import { makePage, withContent } from '@/test/fixtures';
import { jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { HistoryPanel } from './components/HistoryPanel';

const summaries: PageVersionSummary[] = [
  { id: 21, revision: 4, author_login: 'bob', created_at: '2026-11-20T10:00:00Z' },
  { id: 20, revision: 2, author_login: null, created_at: '2026-11-19T10:00:00Z' },
];

const version: PageVersion = {
  id: 21,
  revision: 4,
  author_login: 'bob',
  created_at: '2026-11-20T10:00:00Z',
  page_id: 7,
  title: 'Plan',
  content_md: '## Old heading\n\nOld **text**',
};

function renderPanel(isSaved = true) {
  return renderApp(
    [{ path: '/', element: <HistoryPanel pageId={7} revision={5} isSaved={isSaved} /> }],
    { path: '/' },
  );
}

const listVersions = route('GET', '/api/v1/pages/7/versions?limit=50&offset=0', () =>
  jsonResponse(200, summaries),
);
const getVersion = route('GET', '/api/v1/pages/7/versions/21', () => jsonResponse(200, version));

beforeEach(() => {
  signInAs('alice');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HistoryPanel', () => {
  it('lists versions with revision and author', async () => {
    mockApi(listVersions);
    renderPanel();

    const list = await screen.findByRole('list', { name: 'Versions' });
    const items = within(list).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('r4');
    expect(items[0]).toHaveTextContent('bob');
    expect(items[1]).toHaveTextContent('Deleted user');
  });

  it('saves the current revision and tells whether it was new', async () => {
    const user = userEvent.setup();
    let status = 201;
    const fetchMock = mockApi(
      listVersions,
      route('POST', '/api/v1/pages/7/versions', () =>
        jsonResponse(status, { ...version, revision: 5 }),
      ),
    );
    renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Save version of revision 5' }));
    expect(await screen.findByText('Revision 5 saved as a version')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/pages/7/versions',
      expect.objectContaining({ body: JSON.stringify({ base_revision: 5 }) }),
    );

    status = 200;
    await user.click(screen.getByRole('button', { name: 'Save version of revision 5' }));
    expect(await screen.findByText('Revision 5 is already in the history')).toBeInTheDocument();
  });

  it('previews a version read-only and restores it on top of the current revision', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      listVersions,
      getVersion,
      route('POST', '/api/v1/pages/7/versions/21/restore', () =>
        jsonResponse(200, withContent(makePage(7, null, 0, 'Plan', { revision: 6 }))),
      ),
    );
    renderPanel();

    await user.click(await screen.findByRole('button', { name: /r4/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Revision 4' });
    expect(await within(dialog).findByRole('heading', { name: 'Old heading' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Restore this version' }));
    const confirm = screen.getByRole('dialog', { name: 'Restore revision 4?' });
    await user.click(within(confirm).getByRole('button', { name: 'Restore' }));

    expect(await screen.findByText('Revision 4 restored as revision 6')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/pages/7/versions/21/restore',
      expect.objectContaining({ body: JSON.stringify({ base_revision: 5 }) }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('explains a 409 when the page changed before restoring', async () => {
    const user = userEvent.setup();
    mockApi(
      listVersions,
      getVersion,
      route('POST', '/api/v1/pages/7/versions/21/restore', () =>
        jsonResponse(409, { detail: 'Revision conflict', current_revision: 8 }),
      ),
    );
    renderPanel();

    await user.click(await screen.findByRole('button', { name: /r4/ }));
    await user.click(await screen.findByRole('button', { name: 'Restore this version' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Restore revision 4?' })).getByRole('button', {
        name: 'Restore',
      }),
    );

    expect(
      await screen.findByText(
        'The page changed in the meantime. Check the latest text and try again.',
      ),
    ).toBeInTheDocument();
  });

  it('shows each version once when new versions appear before older ones are loaded', async () => {
    const user = userEvent.setup();
    const summary = (revision: number): PageVersionSummary => ({
      id: 1000 + revision,
      revision,
      author_login: 'bob',
      created_at: '2026-11-20T10:00:00Z',
    });
    // 60 versions exist, newest first; the API pages them by offset.
    let versions = Array.from({ length: 60 }, (_, index) => summary(60 - index));
    mockApi((request) => {
      const match = /^\/api\/v1\/pages\/7\/versions\?limit=50&offset=(\d+)$/.exec(request.url);
      if (!match) return undefined;
      const offset = Number(match[1]);
      return jsonResponse(200, versions.slice(offset, offset + 50));
    });
    renderPanel();

    const list = await screen.findByRole('list', { name: 'Versions' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(50);

    // Another member edits: a new snapshot is added at the head before "Load older" is used.
    versions = [summary(61), ...versions];
    await user.click(screen.getByRole('button', { name: 'Load older versions' }));

    await waitFor(() => {
      expect(within(list).getAllByRole('listitem')).toHaveLength(60);
    });
    const revisions = within(list)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(new Set(revisions).size).toBe(revisions.length);
  });

  it('blocks saving and restoring while the editor has unsaved changes', async () => {
    const user = userEvent.setup();
    mockApi(listVersions, getVersion);
    renderPanel(false);

    expect(
      await screen.findByRole('button', { name: 'Save version of revision 5' }),
    ).toBeDisabled();
    await user.click(await screen.findByRole('button', { name: /r4/ }));
    expect(await screen.findByRole('button', { name: 'Restore this version' })).toBeDisabled();
  });
});
