import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { Page } from '@/api/types';
import { ProjectContext } from '@/features/projects/projectContext';
import { makePage, makeProject, withContent } from '@/test/fixtures';
import { jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { PageEditor } from './components/PageEditor';

const page = withContent(makePage(7, null, 0, 'Plan', { revision: 3 }), 'Original text');

function renderEditor() {
  return renderApp(
    [
      {
        path: '/projects/1/pages/7',
        element: (
          <ProjectContext value={makeProject()}>
            <PageEditor page={page} isNew={false} />
          </ProjectContext>
        ),
      },
    ],
    { path: '/projects/1/pages/7' },
  );
}

function patchBodies(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls
    .filter(([url, init]) => url === '/api/v1/pages/7' && init?.method === 'PATCH')
    .map(([, init]) => JSON.parse(init?.body as string) as Record<string, unknown>);
}

const common = [
  route('GET', '/api/v1/projects/1/pages', () => jsonResponse(200, [page])),
  route('GET', '/api/v1/projects/1/members', () => jsonResponse(200, [])),
];

beforeEach(() => {
  signInAs('alice');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PageEditor', () => {
  it('opens in Preview and switches to the remembered edit mode with E', async () => {
    const user = userEvent.setup();
    mockApi(...common);
    renderEditor();

    expect(screen.getByRole('radio', { name: 'Preview' })).toBeChecked();
    expect(
      within(screen.getByRole('region', { name: 'Preview' })).getByText('Original text'),
    ).toBeInTheDocument();

    await user.keyboard('e');

    expect(screen.getByRole('radio', { name: 'Split' })).toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Markdown source' })).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Source' }));
    expect(localStorage.getItem('projecthub.editMode')).toBe('"source"');
  });

  it('saves with Ctrl+S, and after a conflict overwrites on top of the current revision', async () => {
    const user = userEvent.setup();
    let attempt = 0;
    const fetchMock = mockApi(
      ...common,
      route('PATCH', '/api/v1/pages/7', (body) => {
        attempt += 1;
        if (attempt === 1) {
          return jsonResponse(409, { detail: 'Revision conflict', current_revision: 5 });
        }
        const { title, base_revision } = body as { title: string; base_revision: number };
        const saved: Page = { ...page, title, revision: base_revision + 1 };
        return jsonResponse(200, saved);
      }),
    );
    renderEditor();

    const title = screen.getByRole('textbox', { name: 'Page title' });
    await user.clear(title);
    await user.type(title, 'Plan v2');
    expect(screen.getByRole('status')).toHaveTextContent('Unsaved changes');
    await user.keyboard('{Control>}s{/Control}');

    const dialog = await screen.findByRole('dialog', {
      name: 'This page was changed by someone else',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Overwrite with mine' }));

    await waitFor(() => {
      expect(screen.getAllByRole('status')[0]).toHaveTextContent('Saved');
    });
    expect(patchBodies(fetchMock)).toEqual([
      { title: 'Plan v2', content_md: 'Original text', base_revision: 3 },
      { title: 'Plan v2', content_md: 'Original text', base_revision: 5 },
    ]);
    expect(screen.getByText(/revision 6/)).toBeInTheDocument();
  });

  it('reloads the latest version and discards local edits when asked', async () => {
    const user = userEvent.setup();
    const theirs: Page = { ...page, title: 'Their plan', content_md: 'Their text', revision: 5 };
    mockApi(
      ...common,
      route('PATCH', '/api/v1/pages/7', () =>
        jsonResponse(409, { detail: 'Revision conflict', current_revision: 5 }),
      ),
      route('GET', '/api/v1/pages/7', () => jsonResponse(200, theirs)),
    );
    renderEditor();

    await user.type(screen.getByRole('textbox', { name: 'Page title' }), ' (mine)');
    await user.keyboard('{Control>}s{/Control}');
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Reload latest' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByRole('textbox', { name: 'Page title' })).toHaveValue('Their plan');
    // The preview renders a deferred copy of the text, so it may lag one render behind.
    expect(
      await within(screen.getByRole('region', { name: 'Preview' })).findByText('Their text'),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Markdown source' })).toHaveTextContent(
      'Their text',
    );
    expect(screen.getByText(/revision 5/)).toBeInTheDocument();
  });

  it('shows an offline state with a retry button when the server cannot be reached', async () => {
    const user = userEvent.setup();
    let online = false;
    mockApi(...common, (request) => {
      if (request.method !== 'PATCH') return undefined;
      if (!online) throw new TypeError('Failed to fetch');
      return jsonResponse(200, { ...page, title: 'Plan!', revision: 4 });
    });
    renderEditor();

    await user.type(screen.getByRole('textbox', { name: 'Page title' }), '!');
    await user.keyboard('{Control>}s{/Control}');

    expect(await screen.findByText(/Offline/)).toBeInTheDocument();

    online = true;
    await user.click(screen.getByRole('button', { name: 'retry' }));

    expect(await screen.findByText(/revision 4/)).toBeInTheDocument();
  });
});
