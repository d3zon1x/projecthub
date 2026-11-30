import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { Page } from '@/api/types';
import { ProjectContext } from '@/features/projects/projectContext';
import { makePage, makeProject, withContent } from '@/test/fixtures';
import { jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { PageEditor } from './components/PageEditor';

const page = withContent(makePage(7, null, 0, 'Plan', { revision: 3 }), 'Server text');
const DRAFT_KEY = 'projecthub.draft.1.7.3';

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
      { path: '/elsewhere', element: <p>Somewhere else</p> },
    ],
    { path: '/projects/1/pages/7' },
  );
}

const common = [
  route('GET', '/api/v1/projects/1/pages', () => jsonResponse(200, [page])),
  route('GET', '/api/v1/projects/1/members', () => jsonResponse(200, [])),
];

function patchCalls(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => url === '/api/v1/pages/7' && init?.method === 'PATCH',
  );
}

const savedPage = (body: unknown): Page => {
  const { title, base_revision } = body as { title: string; base_revision: number };
  return { ...page, title, revision: base_revision + 1 };
};

beforeEach(() => {
  signInAs('alice');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('leaving a page with unsaved changes', () => {
  it('saves healthy pending edits first and then leaves without asking', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      ...common,
      route('PATCH', '/api/v1/pages/7', (body) => jsonResponse(200, savedPage(body))),
    );
    const { router } = renderEditor();

    await user.type(screen.getByRole('textbox', { name: 'Page title' }), ' v2');
    void router.navigate('/elsewhere');

    expect(await screen.findByText('Somewhere else')).toBeInTheDocument();
    expect(patchCalls(fetchMock)).toHaveLength(1);
  });

  it('blocks leaving while saving fails, then stays or discards on request', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(...common, (request) => {
      if (request.method === 'PATCH') throw new TypeError('Failed to fetch');
      return undefined;
    });
    const { router } = renderEditor();

    await user.type(screen.getByRole('textbox', { name: 'Page title' }), ' unsaved');
    await user.keyboard('{Control>}s{/Control}');
    expect(await screen.findByText(/Offline/)).toBeInTheDocument();

    void router.navigate('/elsewhere');
    const dialog = await screen.findByRole('dialog', { name: 'Leave this page?' });
    expect(await within(dialog).findByRole('button', { name: 'Copy text' })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Stay' }));
    expect(router.state.location.pathname).toBe('/projects/1/pages/7');
    expect(screen.getByRole('textbox', { name: 'Page title' })).toHaveValue('Plan unsaved');

    void router.navigate('/elsewhere');
    await user.click(
      await within(await screen.findByRole('dialog', { name: 'Leave this page?' })).findByRole(
        'button',
        { name: 'Discard changes' },
      ),
    );

    expect(await screen.findByText('Somewhere else')).toBeInTheDocument();
    const attempts = patchCalls(fetchMock).length;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(patchCalls(fetchMock)).toHaveLength(attempts);
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it('blocks leaving while the conflict dialog is open', async () => {
    const user = userEvent.setup();
    mockApi(
      ...common,
      route('PATCH', '/api/v1/pages/7', () =>
        jsonResponse(409, { detail: 'Revision conflict', current_revision: 5 }),
      ),
    );
    const { router } = renderEditor();

    await user.type(screen.getByRole('textbox', { name: 'Page title' }), '!');
    await user.keyboard('{Control>}s{/Control}');
    await screen.findByRole('dialog', { name: 'This page was changed by someone else' });

    void router.navigate('/elsewhere');

    expect(await screen.findByRole('dialog', { name: 'Leave this page?' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/projects/1/pages/7');
  });

  it('asks before closing the tab only while something is unsaved', async () => {
    const user = userEvent.setup();
    mockApi(
      ...common,
      route('PATCH', '/api/v1/pages/7', (body) => jsonResponse(200, savedPage(body))),
    );
    renderEditor();
    const closeTab = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect(closeTab()).toBe(false);
    await user.type(screen.getByRole('textbox', { name: 'Page title' }), '!');
    expect(closeTab()).toBe(true);

    await user.keyboard('{Control>}s{/Control}');
    await waitFor(() => {
      expect(screen.getAllByRole('status')[0]).toHaveTextContent('Saved');
    });
    expect(closeTab()).toBe(false);
  });
});

describe('local draft backup', () => {
  it('writes every change to localStorage and clears it after a confirmed save', async () => {
    const user = userEvent.setup();
    mockApi(
      ...common,
      route('PATCH', '/api/v1/pages/7', (body) => jsonResponse(200, savedPage(body))),
    );
    renderEditor();

    await user.type(screen.getByRole('textbox', { name: 'Page title' }), ' v2');

    expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null')).toMatchObject({
      title: 'Plan v2',
      content: 'Server text',
      baseRevision: 3,
    });

    await user.keyboard('{Control>}s{/Control}');
    await waitFor(() => {
      expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    });
  });

  it('offers to restore a newer local draft and saves it against its own base revision', async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      'projecthub.draft.1.7.2',
      JSON.stringify({ title: 'Plan', content: 'Draft text', baseRevision: 2, savedAt: 1 }),
    );
    const fetchMock = mockApi(
      ...common,
      route('PATCH', '/api/v1/pages/7', () =>
        jsonResponse(409, { detail: 'Revision conflict', current_revision: 3 }),
      ),
    );
    renderEditor();

    const dialog = await screen.findByRole('dialog', { name: 'Restore unsaved draft?' });
    await user.click(within(dialog).getByRole('button', { name: 'Restore draft' }));

    const preview = screen.getByRole('region', { name: 'Preview' });
    expect(await within(preview).findByText('Draft text')).toBeInTheDocument();

    await user.keyboard('{Control>}s{/Control}');
    expect(
      await screen.findByRole('dialog', { name: 'This page was changed by someone else' }),
    ).toBeInTheDocument();
    const [, init] = patchCalls(fetchMock)[0] ?? [];
    expect(JSON.parse(init?.body as string)).toMatchObject({
      content_md: 'Draft text',
      base_revision: 2,
    });
  });

  it('drops the local draft when the user discards it', async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      'projecthub.draft.1.7.3',
      JSON.stringify({ title: 'Plan', content: 'Old draft', baseRevision: 3, savedAt: 1 }),
    );
    mockApi(...common);
    renderEditor();

    const dialog = await screen.findByRole('dialog', { name: 'Restore unsaved draft?' });
    await user.click(within(dialog).getByRole('button', { name: 'Discard' }));

    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    const preview = screen.getByRole('region', { name: 'Preview' });
    expect(within(preview).getByText('Server text')).toBeInTheDocument();
  });

  it('does not ask when the stored draft matches the server text', () => {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ title: 'Plan', content: 'Server text', baseRevision: 3, savedAt: 1 }),
    );
    mockApi(...common);
    renderEditor();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('copying unsaved text', () => {
  it('offers Copy text when saving fails', async () => {
    const user = userEvent.setup();
    // user-event installs a clipboard stub on setup.
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    mockApi(...common, (request) => {
      if (request.method === 'PATCH') return jsonResponse(500, { detail: 'Internal Server Error' });
      return undefined;
    });
    renderEditor();

    await user.type(screen.getByRole('textbox', { name: 'Page title' }), '!');
    await user.keyboard('{Control>}s{/Control}');
    await user.click(await screen.findByRole('button', { name: 'Copy text' }));

    expect(writeText).toHaveBeenCalledWith('# Plan!\n\nServer text');
  });
});
