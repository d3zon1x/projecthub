import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { PageSummary } from '@/api/types';
import { ProjectContext } from '@/features/projects/projectContext';
import { makePage, makeProject, withContent } from '@/test/fixtures';
import { jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { PagesSection } from './components/PagesSection';

let pages: PageSummary[] = [];

function renderSection() {
  const section = (
    <ProjectContext value={makeProject()}>
      <PagesSection />
    </ProjectContext>
  );
  return renderApp(
    [
      { path: '/projects/1', element: section },
      { path: '/projects/1/pages/:pageId', element: section },
    ],
    { path: '/projects/1' },
  );
}

const listPages = route('GET', '/api/v1/projects/1/pages', () => jsonResponse(200, pages));

beforeEach(() => {
  signInAs('alice');
  pages = [makePage(1, null, 0, 'Guide')];
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Markdown import and export', () => {
  it('imports .md files from the picker, rejects other files and opens a single import', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const fetchMock = mockApi(
      listPages,
      route('POST', '/api/v1/projects/1/pages/import', () => {
        const imported = makePage(5, null, 1, 'Meeting notes');
        pages = [...pages, imported];
        return jsonResponse(201, withContent(imported, '# Meeting notes'));
      }),
    );
    const { router } = renderSection();
    await screen.findByRole('link', { name: 'Guide' });

    await user.upload(screen.getByLabelText('Markdown files to import'), [
      new File(['# Meeting notes'], 'meeting.md'),
      new File(['plain'], 'todo.txt'),
    ]);

    expect(await screen.findByText('todo.txt: only .md files can be imported')).toBeInTheDocument();
    expect(await screen.findByText('“Meeting notes” imported')).toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/projects/1/pages/5');
    });
    const imports = fetchMock.mock.calls.filter(
      ([url]) => url === '/api/v1/projects/1/pages/import',
    );
    expect(imports).toHaveLength(1);
    expect(imports[0]?.[1]?.body).toBeInstanceOf(FormData);
  });

  it('shows why the server refused an import', async () => {
    const user = userEvent.setup();
    mockApi(
      listPages,
      route('POST', '/api/v1/projects/1/pages/import', () =>
        jsonResponse(415, { detail: 'Markdown file must be UTF-8 encoded' }),
      ),
    );
    renderSection();
    await screen.findByRole('link', { name: 'Guide' });

    await user.upload(screen.getByLabelText('Markdown files to import'), new File(['x'], 'bad.md'));

    expect(
      await screen.findByText('bad.md: Markdown file must be UTF-8 encoded'),
    ).toBeInTheDocument();
  });

  it('exports a page under the name the server gives it', async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => 'blob:export');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this.download);
    });
    mockApi(
      listPages,
      route(
        'GET',
        '/api/v1/pages/1/export',
        () =>
          new Response('# Guide', {
            headers: {
              'Content-Disposition': `attachment; filename="Guide.md"; filename*=UTF-8''Guide.md`,
            },
          }),
      ),
    );
    renderSection();

    await user.click(await screen.findByRole('button', { name: 'Actions for Guide' }));
    await user.click(screen.getByRole('menuitem', { name: 'Export .md' }));

    await waitFor(() => {
      expect(clicked).toEqual(['Guide.md']);
    });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
  });
});
