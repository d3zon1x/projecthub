import { EditorView } from '@codemirror/view';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { Page } from '@/api/types';
import { WorkspaceLayout } from '@/app/layouts/WorkspaceLayout';
import { PageScreen } from '@/features/pages/components/PageScreen';
import { makePage, makeProject, withContent } from '@/test/fixtures';
import { jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

/** A server that applies PATCHes like the API: 409 on a stale base revision, partial updates. */
function pageServer(initial: Page) {
  let page = initial;
  const handlers = [
    route('GET', '/api/v1/projects', () => jsonResponse(200, [makeProject()])),
    route('GET', '/api/v1/projects/1', () => jsonResponse(200, makeProject())),
    route('GET', '/api/v1/projects/1/pages', () => jsonResponse(200, [page])),
    route('GET', '/api/v1/projects/1/members', () => jsonResponse(200, [])),
    route('GET', '/api/v1/projects/1/trash', () => jsonResponse(200, [])),
    route('GET', `/api/v1/pages/${initial.id}`, () => jsonResponse(200, page)),
    route('PATCH', `/api/v1/pages/${initial.id}`, (body) => {
      const { title, content_md, base_revision } = body as {
        title?: string;
        content_md?: string;
        base_revision: number;
      };
      if (base_revision !== page.revision) {
        return jsonResponse(409, { detail: 'Revision conflict', current_revision: page.revision });
      }
      page = {
        ...page,
        title: title ?? page.title,
        content_md: content_md ?? page.content_md,
        revision: page.revision + 1,
      };
      return jsonResponse(200, page);
    }),
  ];
  return { handlers, current: () => page };
}

/** Type into CodeMirror the way its own input handling does: one transaction at the end. */
function appendToEditor(text: string) {
  const element = document.querySelector<HTMLElement>('.cm-editor');
  const view = element ? EditorView.findFromDOM(element) : null;
  if (!view) throw new Error('editor is not mounted');
  act(() => {
    view.dispatch({ changes: { from: view.state.doc.length, insert: text } });
  });
}

beforeEach(() => {
  signInAs('alice');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Loads the lazy editor and waits for the real 1.5 s autosave debounce. */
const SLOW_TEST_MS = 15_000;

describe('renaming the open page from the tree', () => {
  it(
    'keeps unsaved text and saves it on top of the rename without a conflict',
    async () => {
      const user = userEvent.setup();
      const server = pageServer(withContent(makePage(7, null, 0, 'Plan', { revision: 3 }), 'Text'));
      mockApi(...server.handlers);
      renderApp(
        [
          {
            path: '/projects/:projectId',
            element: <WorkspaceLayout />,
            children: [{ path: 'pages/:pageId', element: <PageScreen /> }],
          },
        ],
        { path: '/projects/1/pages/7' },
      );
      await screen.findByRole('textbox', { name: 'Page title' }, { timeout: 5000 });
      await user.keyboard('e');

      appendToEditor(' and more');
      (await screen.findByRole('link', { name: 'Plan' })).focus();
      await user.keyboard('{F2}');
      const rename = within(screen.getByRole('list', { name: 'Pages' })).getByRole('textbox', {
        name: 'Page title',
      });
      await user.clear(rename);
      await user.type(rename, 'Roadmap{Enter}');

      await waitFor(
        () => {
          expect(server.current()).toMatchObject({ title: 'Roadmap', content_md: 'Text and more' });
        },
        { timeout: 8000 },
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      const editorTitle = screen.getByRole('region', { name: 'Preview' });
      expect(within(editorTitle).getByRole('textbox', { name: 'Page title' })).toHaveValue(
        'Roadmap',
      );
    },
    SLOW_TEST_MS,
  );
});
