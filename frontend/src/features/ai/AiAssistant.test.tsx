import { undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { AiRequest } from '@/api/types';
import { WorkspaceLayout } from '@/app/layouts/WorkspaceLayout';
import { PageScreen } from '@/features/pages/components/PageScreen';
import { makePage, makeProject, withContent } from '@/test/fixtures';
import { jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

const TEXT = 'The quick fox jumps.';
const LAZY_EDITOR = { timeout: 5000 };

// The first test loads the lazy editor, which can take seconds while the whole suite runs.
vi.setConfig({ testTimeout: 15_000 });

type Handler = Parameters<typeof mockApi>[number];

function sse(...events: [string, Record<string, string>][]): Response {
  const body = events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
  return new Response(body.join(''), {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

function pageRoutes(content: string, ai: boolean): Handler[] {
  const page = withContent(makePage(7, null, 0, 'Notes'), content);
  return [
    route('GET', '/api/v1/features', () => jsonResponse(200, { ai })),
    route('GET', '/api/v1/projects', () => jsonResponse(200, [makeProject()])),
    route('GET', '/api/v1/projects/1', () => jsonResponse(200, makeProject())),
    route('GET', '/api/v1/projects/1/pages', () => jsonResponse(200, [page])),
    route('GET', '/api/v1/projects/1/members', () => jsonResponse(200, [])),
    route('GET', '/api/v1/projects/1/trash', () => jsonResponse(200, [])),
    route('GET', '/api/v1/pages/7', () => jsonResponse(200, page)),
    route('PATCH', '/api/v1/pages/7', () => jsonResponse(200, { ...page, revision: 2 })),
  ];
}

function renderPage() {
  return renderApp(
    [
      {
        path: '/projects/:projectId',
        element: <WorkspaceLayout />,
        children: [{ path: 'pages/:pageId', element: <PageScreen /> }],
      },
    ],
    { path: '/projects/1/pages/7' },
  );
}

/** Open the page in Source mode and return its CodeMirror view. */
async function openEditor(user: ReturnType<typeof userEvent.setup>): Promise<EditorView> {
  await user.click(await screen.findByRole('radio', { name: 'Source' }, LAZY_EDITOR));
  const content = await screen.findByRole('textbox', { name: 'Markdown source' }, LAZY_EDITOR);
  const view = EditorView.findFromDOM(content);
  if (!view) throw new Error('editor is not mounted');
  return view;
}

function select(view: EditorView, text: string) {
  const from = view.state.doc.toString().indexOf(text);
  act(() => {
    view.focus();
    view.dispatch({ selection: { anchor: from, head: from + text.length } });
  });
}

function rightClick(view: EditorView, shiftKey = false): boolean {
  return fireEvent.contextMenu(view.contentDOM, { clientX: 40, clientY: 60, shiftKey });
}

beforeEach(() => {
  signInAs('alice');
  localStorage.clear();
  signInAs('alice');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('selection menu', () => {
  it('replaces the native menu only for selected text without Shift', async () => {
    const user = userEvent.setup();
    mockApi(...pageRoutes(TEXT, true));
    renderPage();
    const view = await openEditor(user);

    expect(rightClick(view)).toBe(true);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    select(view, 'quick fox');
    expect(rightClick(view, true)).toBe(true);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    expect(rightClick(view)).toBe(false);
    const menu = await screen.findByRole('menu', { name: 'Selection actions' });
    expect(within(menu).getByRole('menuitem', { name: 'Bold' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Improve writing' })).toBeInTheDocument();
  });

  it('opens with Ctrl+J and works with the keyboard', async () => {
    const user = userEvent.setup();
    mockApi(...pageRoutes(TEXT, true));
    renderPage();
    const view = await openEditor(user);
    select(view, 'quick');

    await user.keyboard('{Control>}j{/Control}');
    const menu = await screen.findByRole('menu', { name: 'Selection actions' });
    await user.keyboard('{End}');
    expect(within(menu).getByRole('menuitem', { name: 'Format with AI…' })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(within(menu).getByRole('menuitem', { name: 'Bold' })).toHaveFocus();

    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(view.state.doc.toString()).toBe('The **quick** fox jumps.');
    });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(view.hasFocus).toBe(true);
    });
  });

  it('opens submenus with the arrow keys', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      route('POST', '/api/v1/pages/7/ai', (body) => {
        requests.push(body as AiRequest);
        return sse(['done', { text: 'Der schnelle Fuchs' }]);
      }),
    );
    renderPage();
    const view = await openEditor(user);
    select(view, 'quick fox');

    await user.keyboard('{Control>}j{/Control}');
    await screen.findByRole('menu', { name: 'Selection actions' });
    await user.keyboard('{End}{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Translate' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'English' })).toHaveFocus();
    });
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');

    await screen.findByRole('region', { name: 'AI result' });
    expect(requests).toEqual([
      { action: 'translate', text: 'quick fox', options: { language: 'German' } },
    ]);
  });

  it('shows only formatting when the server has no AI', async () => {
    const user = userEvent.setup();
    mockApi(...pageRoutes(TEXT, false));
    renderPage();
    const view = await openEditor(user);
    select(view, 'quick');

    rightClick(view);

    const menu = await screen.findByRole('menu', { name: 'Selection actions' });
    expect(within(menu).getByRole('menuitem', { name: 'Heading 2' })).toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: 'Improve writing' })).toBeNull();
    expect(within(menu).queryByText('AI')).toBeNull();
  });
});

describe('AI result', () => {
  it('streams the answer, shows the changes and applies them as one undo step', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      route('POST', '/api/v1/pages/7/ai', (body) => {
        requests.push(body as AiRequest);
        return sse(
          ['delta', { text: 'fast ' }],
          ['delta', { text: 'brown fox' }],
          ['done', { text: 'fast brown fox' }],
        );
      }),
    );
    renderPage();
    const view = await openEditor(user);
    select(view, 'quick fox');

    rightClick(view);
    await user.click(await screen.findByRole('menuitem', { name: 'Improve writing' }));

    const panel = await screen.findByRole('region', { name: 'AI result' });
    expect(await within(panel).findByText('Review the changes')).toBeInTheDocument();
    expect(requests).toEqual([{ action: 'improve', text: 'quick fox' }]);
    expect(panel.querySelector('del')).toHaveTextContent('quick');
    expect(panel.querySelector('ins')).toHaveTextContent('fast');
    expect(view.state.doc.toString()).toBe(TEXT);

    await user.click(within(panel).getByRole('button', { name: 'Accept' }));

    expect(view.state.doc.toString()).toBe('The fast brown fox jumps.');
    expect(screen.queryByRole('region', { name: 'AI result' })).not.toBeInTheDocument();
    act(() => {
      undo(view);
    });
    expect(view.state.doc.toString()).toBe(TEXT);
  });

  it('follows edits made elsewhere but refuses to apply when the text itself changed', async () => {
    const user = userEvent.setup();
    mockApi(
      ...pageRoutes(TEXT, true),
      route('POST', '/api/v1/pages/7/ai', () =>
        sse(['done', { text: 'Quick fox' }], ['done', { text: 'unused' }]),
      ),
    );
    renderPage();
    const view = await openEditor(user);
    select(view, 'quick fox');
    rightClick(view);
    await user.click(await screen.findByRole('menuitem', { name: 'Fix spelling and grammar' }));
    const panel = await screen.findByRole('region', { name: 'AI result' });
    await within(panel).findByText('Review the changes');

    act(() => {
      view.dispatch({ changes: { from: 0, insert: 'Intro. ' } });
    });
    await user.click(within(panel).getByRole('button', { name: 'Accept' }));
    expect(view.state.doc.toString()).toBe('Intro. The Quick fox jumps.');

    select(view, 'Quick fox');
    rightClick(view);
    await user.click(await screen.findByRole('menuitem', { name: 'Improve writing' }));
    const second = await screen.findByRole('region', { name: 'AI result' });
    await within(second).findByText('Review the changes');
    act(() => {
      const from = view.state.doc.toString().indexOf('fox');
      view.dispatch({ changes: { from, to: from + 3, insert: 'dog' } });
    });
    await user.click(within(second).getByRole('button', { name: 'Accept' }));

    expect(within(second).getByRole('alert')).toHaveTextContent(
      'The text changed while the AI was writing',
    );
    expect(view.state.doc.toString()).toBe('Intro. The Quick dog jumps.');
  });

  it('formats the whole page with the chosen options', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      route('POST', '/api/v1/pages/7/ai', (body) => {
        requests.push(body as AiRequest);
        return sse(['done', { text: '## The quick fox jumps.' }]);
      }),
    );
    renderPage();
    const view = await openEditor(user);
    select(view, 'quick');
    rightClick(view);
    await user.click(await screen.findByRole('menuitem', { name: 'Format with AI…' }));

    const dialog = await screen.findByRole('dialog', { name: 'Format with AI' });
    await user.click(within(dialog).getByRole('radio', { name: 'Whole page' }));
    await user.click(within(dialog).getByRole('button', { name: 'Emphasis' }));
    await user.click(within(dialog).getByRole('button', { name: 'Tables' }));
    await user.click(within(dialog).getByRole('radio', { name: 'H1' }));
    await user.click(within(dialog).getByRole('button', { name: 'Format' }));
    const panel = await screen.findByRole('region', { name: 'AI result' });
    await user.click(await within(panel).findByRole('button', { name: 'Accept' }));

    expect(requests).toEqual([
      {
        action: 'format',
        text: TEXT,
        options: {
          mode: 'keep_wording',
          elements: ['headings', 'lists', 'tables'],
          top_heading_level: 1,
        },
      },
    ]);
    expect(view.state.doc.toString()).toBe('## The quick fox jumps.');
  });

  it('cancels the request', async () => {
    const user = userEvent.setup();
    let aborted = false;
    const fetchMock = mockApi(...pageRoutes(TEXT, true));
    const handleOthers = fetchMock.getMockImplementation();
    fetchMock.mockImplementation((input, init) => {
      if (typeof input === 'string' && input.endsWith('/ai')) {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('event: delta\ndata: {"text":"Half"}\n\n'));
            init?.signal?.addEventListener('abort', () => {
              aborted = true;
              controller.error(new DOMException('Aborted', 'AbortError'));
            });
          },
        });
        return Promise.resolve(new Response(body, { status: 200 }));
      }
      if (!handleOthers) throw new Error('no handlers');
      return handleOthers(input, init);
    });
    renderPage();
    const view = await openEditor(user);
    select(view, 'quick fox');
    rightClick(view);
    await user.click(await screen.findByRole('menuitem', { name: 'Make longer' }));

    const panel = await screen.findByRole('region', { name: 'AI result' });
    expect(await within(panel).findByText('Half')).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Cancel' }));

    expect(aborted).toBe(true);
    expect(screen.queryByRole('region', { name: 'AI result' })).not.toBeInTheDocument();
    expect(view.state.doc.toString()).toBe(TEXT);
  });

  it('says how long to wait after the rate limit', async () => {
    const user = userEvent.setup();
    mockApi(
      ...pageRoutes(TEXT, true),
      route('POST', '/api/v1/pages/7/ai', () =>
        jsonResponse(429, { detail: 'Too many requests.', retry_after_seconds: 37 }),
      ),
    );
    renderPage();
    const view = await openEditor(user);
    select(view, 'quick fox');
    rightClick(view);
    await user.click(await screen.findByRole('menuitem', { name: 'Make shorter' }));

    const panel = await screen.findByRole('region', { name: 'AI result' });
    expect(await within(panel).findByRole('alert')).toHaveTextContent('Try again in 37 s.');
    expect(within(panel).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('writes new text where /ai was typed', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes('Intro\n', true),
      route('POST', '/api/v1/pages/7/ai', (body) => {
        requests.push(body as AiRequest);
        return sse(['done', { text: 'A new paragraph.' }]);
      }),
    );
    renderPage();
    const view = await openEditor(user);
    act(() => {
      view.focus();
      view.dispatch({
        changes: { from: view.state.doc.length, insert: '/ai' },
        selection: { anchor: view.state.doc.length + 3 },
      });
    });

    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Write with AI' });
    await user.type(within(dialog).getByLabelText('Instruction'), 'Add a summary');
    await user.click(within(dialog).getByRole('button', { name: 'Write' }));
    const panel = await screen.findByRole('region', { name: 'AI result' });
    await user.click(await within(panel).findByRole('button', { name: 'Accept' }));

    expect(requests).toEqual([
      {
        action: 'custom',
        text: 'Intro\n',
        instruction: 'Add a summary',
        options: { placement: 'insert' },
      },
    ]);
    expect(view.state.doc.toString()).toBe('Intro\n\nA new paragraph.');
  });

  it('lets Enter on /ai add a line when the server has no AI', async () => {
    const user = userEvent.setup();
    mockApi(...pageRoutes('', false));
    renderPage();
    const view = await openEditor(user);
    act(() => {
      view.focus();
      view.dispatch({ changes: { from: 0, insert: '/ai' }, selection: { anchor: 3 } });
    });

    await user.keyboard('{Enter}');

    expect(view.state.doc.toString()).toBe('/ai\n');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
