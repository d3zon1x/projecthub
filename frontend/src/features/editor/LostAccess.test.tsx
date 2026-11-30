import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { queryKeys } from '@/api/queryKeys';
import type { Page } from '@/api/types';
import { WorkspaceLayout } from '@/app/layouts/WorkspaceLayout';
import { PageScreen } from '@/features/pages/components/PageScreen';
import { ProjectHome } from '@/features/projects/components/ProjectHome';
import { ProjectContext } from '@/features/projects/projectContext';
import { makePage, makeProject, withContent } from '@/test/fixtures';
import { jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { PageEditor } from './components/PageEditor';

const page = withContent(makePage(7, null, 0, 'Plan', { revision: 3 }), 'Server text');
const noAccess = { detail: 'User has no access to this project' };
/** The workspace loads the editor lazily; its first import can take a while on a busy test run. */
const LAZY_EDITOR = { timeout: 5000 };

const sidebar = [
  route('GET', '/api/v1/projects', () => jsonResponse(200, [makeProject()])),
  route('GET', '/api/v1/projects/1/pages', () => jsonResponse(200, [page])),
  route('GET', '/api/v1/projects/1/members', () => jsonResponse(200, [])),
  route('GET', '/api/v1/projects/1/trash', () => jsonResponse(200, [])),
];

function patchCount(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH').length;
}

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
      { path: '/', element: <p>Project list</p> },
    ],
    { path: '/projects/1/pages/7' },
  );
}

beforeEach(() => {
  signInAs('alice');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('losing access while editing', () => {
  it('explains a 403 on save, stops autosaving and offers Copy text and a way out', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      ...sidebar,
      route('PATCH', '/api/v1/pages/7', () => jsonResponse(403, noAccess)),
    );
    const { router } = renderEditor();

    await user.type(screen.getByRole('textbox', { name: 'Page title' }), ' v2');
    await user.keyboard('{Control>}s{/Control}');

    const dialog = await screen.findByRole('dialog', {
      name: 'You no longer have access to this page',
    });
    expect(dialog).toHaveTextContent('removed from the project');
    expect(within(dialog).getByRole('button', { name: 'Copy text' })).toBeInTheDocument();
    expect(patchCount(fetchMock)).toBe(1);

    await user.click(within(dialog).getByRole('link', { name: 'Go to projects' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    expect(patchCount(fetchMock)).toBe(1);
    expect(localStorage.getItem('projecthub.draft.1.7.3')).toContain('Plan v2');
  });

  it('explains a 404 on save as a deleted or trashed page', async () => {
    const user = userEvent.setup();
    mockApi(
      ...sidebar,
      route('PATCH', '/api/v1/pages/7', () => jsonResponse(404, { detail: 'Page not found' })),
    );
    renderEditor();

    await user.type(screen.getByRole('textbox', { name: 'Page title' }), '!');
    await user.keyboard('{Control>}s{/Control}');

    expect(
      await screen.findByRole('dialog', { name: 'You no longer have access to this page' }),
    ).toHaveTextContent('deleted or moved to the trash');
  });

  it('keeps the editor and its text when the page itself can no longer be loaded', async () => {
    const user = userEvent.setup();
    let pageStatus = 200;
    mockApi(
      ...sidebar,
      route('GET', '/api/v1/projects/1', () => jsonResponse(200, makeProject())),
      route('GET', '/api/v1/pages/7', () =>
        pageStatus === 200
          ? jsonResponse(200, page)
          : jsonResponse(404, { detail: 'Page not found' }),
      ),
    );
    const { queryClient } = renderApp(
      [
        {
          path: '/projects/:projectId',
          element: <WorkspaceLayout />,
          children: [{ path: 'pages/:pageId', element: <PageScreen /> }],
        },
      ],
      { path: '/projects/1/pages/7' },
    );

    const title = await screen.findByRole('textbox', { name: 'Page title' }, LAZY_EDITOR);
    await user.type(title, ' typed');
    pageStatus = 404;
    await queryClient.invalidateQueries({ queryKey: queryKeys.page(7) });

    expect(
      await screen.findByRole('dialog', { name: 'You no longer have access to this page' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Page title', hidden: true })).toHaveValue(
      'Plan typed',
    );
  });

  it('shows a plain notice instead of a dialog when a page being read disappears', async () => {
    let pageStatus = 200;
    mockApi(
      ...sidebar,
      route('GET', '/api/v1/projects/1', () => jsonResponse(200, makeProject())),
      route('GET', '/api/v1/pages/7', () =>
        pageStatus === 200
          ? jsonResponse(200, page)
          : jsonResponse(404, { detail: 'Page not found' }),
      ),
    );
    const { queryClient } = renderApp(
      [
        {
          path: '/projects/:projectId',
          element: <WorkspaceLayout />,
          children: [{ path: 'pages/:pageId', element: <PageScreen /> }],
        },
      ],
      { path: '/projects/1/pages/7' },
    );

    await screen.findByRole('textbox', { name: 'Page title' }, LAZY_EDITOR);
    pageStatus = 404;
    await queryClient.invalidateQueries({ queryKey: queryKeys.page(7) });

    expect(await screen.findByText('This page is not available')).toBeInTheDocument();
    expect(screen.getByText('The page was deleted or moved to the trash.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('reports a project that became inaccessible without unmounting the open page', async () => {
    const user = userEvent.setup();
    let projectStatus = 200;
    mockApi(
      ...sidebar,
      route('GET', '/api/v1/projects/1', () =>
        projectStatus === 200 ? jsonResponse(200, makeProject()) : jsonResponse(403, noAccess),
      ),
      route('GET', '/api/v1/pages/7', () => jsonResponse(200, page satisfies Page)),
    );
    const { queryClient } = renderApp(
      [
        {
          path: '/projects/:projectId',
          element: <WorkspaceLayout />,
          children: [{ path: 'pages/:pageId', element: <PageScreen /> }],
        },
      ],
      { path: '/projects/1/pages/7' },
    );

    await user.type(
      await screen.findByRole('textbox', { name: 'Page title' }, LAZY_EDITOR),
      ' typed',
    );
    projectStatus = 403;
    await queryClient.invalidateQueries({ queryKey: queryKeys.project(1), exact: true });

    const dialog = await screen.findByRole('dialog', {
      name: 'You no longer have access to this page',
    });
    expect(within(dialog).getByRole('button', { name: 'Copy text' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Page title', hidden: true })).toHaveValue(
      'Plan typed',
    );
  });

  it('tells a user on the project home that the project is no longer accessible', async () => {
    let projectStatus = 200;
    mockApi(
      ...sidebar,
      route('GET', '/api/v1/projects/1', () =>
        projectStatus === 200 ? jsonResponse(200, makeProject()) : jsonResponse(403, noAccess),
      ),
    );
    const { queryClient } = renderApp(
      [
        {
          path: '/projects/:projectId',
          element: <WorkspaceLayout />,
          children: [{ index: true, element: <ProjectHome /> }],
        },
      ],
      { path: '/projects/1' },
    );
    expect(await screen.findByText('No pages yet')).toBeInTheDocument();

    projectStatus = 403;
    await queryClient.invalidateQueries({ queryKey: queryKeys.project(1), exact: true });

    expect(
      await screen.findByText('You no longer have access to this project'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to projects' })).toHaveAttribute('href', '/');
  });

  function renderTrashableWorkspace() {
    let trashed = false;
    mockApi(
      route('GET', '/api/v1/projects', () => jsonResponse(200, [makeProject()])),
      route('GET', '/api/v1/projects/1', () => jsonResponse(200, makeProject())),
      route('GET', '/api/v1/projects/1/pages', () => jsonResponse(200, trashed ? [] : [page])),
      route('GET', '/api/v1/projects/1/members', () => jsonResponse(200, [])),
      route('GET', '/api/v1/projects/1/trash', () => jsonResponse(200, [])),
      route('GET', '/api/v1/pages/7', () =>
        trashed ? jsonResponse(404, { detail: 'Page not found' }) : jsonResponse(200, page),
      ),
      route('DELETE', '/api/v1/pages/7', () => {
        trashed = true;
        return jsonResponse(204, null);
      }),
      route('PATCH', '/api/v1/pages/7', () => jsonResponse(404, { detail: 'Page not found' })),
    );
    return renderApp(
      [
        {
          path: '/projects/:projectId',
          element: <WorkspaceLayout />,
          children: [
            { index: true, element: <ProjectHome /> },
            { path: 'pages/:pageId', element: <PageScreen /> },
          ],
        },
      ],
      { path: '/projects/1/pages/7' },
    );
  }

  it('goes to the project home when the open page, with nothing unsaved, is moved to the trash', async () => {
    const user = userEvent.setup();
    const { router } = renderTrashableWorkspace();

    await screen.findByRole('textbox', { name: 'Page title' }, LAZY_EDITOR);
    await user.click(screen.getByRole('button', { name: 'Actions for Plan' }));
    await user.click(screen.getByRole('menuitem', { name: 'Move to trash' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/projects/1');
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('No pages yet')).toBeInTheDocument();
  });

  it('keeps typed text when the open page is moved to the trash before it was saved', async () => {
    const user = userEvent.setup();
    const { router } = renderTrashableWorkspace();

    await user.type(
      await screen.findByRole('textbox', { name: 'Page title' }, LAZY_EDITOR),
      ' typed',
    );
    await user.click(screen.getByRole('button', { name: 'Actions for Plan' }));
    await user.click(screen.getByRole('menuitem', { name: 'Move to trash' }));

    expect(
      await screen.findByRole('dialog', { name: 'You no longer have access to this page' }),
    ).toHaveTextContent('deleted or moved to the trash');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Page title', hidden: true })).toHaveValue(
      'Plan typed',
    );
    expect(localStorage.getItem('projecthub.draft.1.7.3')).toContain('Plan typed');
    expect(router.state.location.pathname).toBe('/projects/1/pages/7');
  });
});
