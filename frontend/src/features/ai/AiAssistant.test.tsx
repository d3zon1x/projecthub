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
type User = ReturnType<typeof userEvent.setup>;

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
    route('GET', '/api/v1/features', () => jsonResponse(200, { ai, google: false })),
    route('GET', '/api/v1/projects', () => jsonResponse(200, [makeProject()])),
    route('GET', '/api/v1/projects/1', () => jsonResponse(200, makeProject())),
    route('GET', '/api/v1/projects/1/pages', () => jsonResponse(200, [page])),
    route('GET', '/api/v1/projects/1/members', () => jsonResponse(200, [])),
    route('GET', '/api/v1/projects/1/trash', () => jsonResponse(200, [])),
    route('GET', '/api/v1/pages/7', () => jsonResponse(200, page)),
    route('PATCH', '/api/v1/pages/7', () => jsonResponse(200, { ...page, revision: 2 })),
  ];
}

/** The AI endpoint answering each request with the next reply (the last one repeats). */
function aiRoute(requests: AiRequest[], ...replies: (() => Response)[]): Handler {
  return route('POST', '/api/v1/pages/7/ai', (body) => {
    requests.push(body as AiRequest);
    const reply = replies[Math.min(requests.length, replies.length) - 1];
    if (!reply) throw new Error('no reply');
    return reply();
  });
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
async function openEditor(user: User): Promise<EditorView> {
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

function placeCursor(view: EditorView, position: number) {
  act(() => {
    view.focus();
    view.dispatch({ selection: { anchor: position } });
  });
}

/**
 * Right-click at `position` (default: on the selection, or the cursor). jsdom has no layout, so the
 * editor cannot tell the position under the pointer by itself. Returns whether the browser's own menu
 * would open (the event was not cancelled).
 */
function rightClick(
  view: EditorView,
  { shiftKey = false, position = view.state.selection.main.head } = {},
) {
  vi.spyOn(view, 'posAtCoords').mockReturnValue(position);
  return fireEvent.contextMenu(view.contentDOM, { clientX: 40, clientY: 60, shiftKey });
}

async function openPanel(user: User) {
  await user.click(await screen.findByRole('button', { name: 'AI' }));
  return screen.findByRole('dialog', { name: 'AI assistant' });
}

async function result() {
  return screen.findByRole('region', { name: 'AI result' });
}

beforeEach(() => {
  localStorage.clear();
  signInAs('alice');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AI button', () => {
  it('opens the AI tab of the page drawer next to the editor', async () => {
    const user = userEvent.setup();
    mockApi(...pageRoutes(TEXT, true));
    renderPage();
    const view = await openEditor(user);

    const drawer = await openPanel(user);

    expect(within(drawer).getByRole('tab', { name: 'AI', selected: true })).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Summarize' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'AI' })).toHaveAttribute('aria-pressed', 'true');
    select(view, 'quick');
    expect(view.hasFocus).toBe(true);

    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'AI assistant' })).toBeInTheDocument();
  });

  it('stays visible but disabled, with the reason, when AI is not configured', async () => {
    const user = userEvent.setup();
    mockApi(...pageRoutes(TEXT, false));
    renderPage();
    await openEditor(user);

    const button = await screen.findByRole('button', { name: 'AI' });
    await waitFor(() => {
      expect(button).toHaveAccessibleDescription('AI is not configured on this server');
    });
    expect(button).toHaveAttribute('aria-disabled', 'true');

    await user.click(button);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Attachments' }));
    const drawer = await screen.findByRole('dialog', { name: 'Attachments' });
    expect(within(drawer).queryByRole('tab', { name: 'AI' })).toBeNull();
  });
});

describe('AI panel', () => {
  it('enables the selection actions only while text is selected and shows it', async () => {
    const user = userEvent.setup();
    mockApi(...pageRoutes(TEXT, true));
    renderPage();
    const view = await openEditor(user);
    placeCursor(view, 0);
    const drawer = await openPanel(user);

    expect(within(drawer).getByText('Select text first')).toBeInTheDocument();
    for (const name of ['Rewrite', 'Shorten', 'Expand', 'Change tone', 'Translate']) {
      expect(within(drawer).getByRole('button', { name })).toBeDisabled();
    }

    select(view, 'quick fox');

    expect(within(drawer).getByText('quick fox')).toBeInTheDocument();
    for (const name of ['Rewrite', 'Shorten', 'Expand', 'Change tone', 'Translate']) {
      expect(within(drawer).getByRole('button', { name })).toBeEnabled();
    }
  });

  it('continues the text before the cursor, or the whole page when the cursor is at its start', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      aiRoute(requests, () => sse(['done', { text: 'x' }])),
    );
    renderPage();
    const view = await openEditor(user);
    const drawer = await openPanel(user);

    placeCursor(view, 'The quick'.length);
    await user.click(within(drawer).getByRole('button', { name: 'Continue writing' }));
    await within(await result()).findByRole('button', { name: 'Accept' });
    placeCursor(view, 0);
    await user.click(within(drawer).getByRole('button', { name: 'Continue writing' }));

    await waitFor(() => {
      expect(requests).toEqual([
        { action: 'continue', text: 'The quick' },
        { action: 'continue', text: TEXT },
      ]);
    });
  });

  it('offers nothing to continue on an empty page', async () => {
    const user = userEvent.setup();
    mockApi(...pageRoutes('', true));
    renderPage();
    await openEditor(user);
    const drawer = await openPanel(user);

    expect(within(drawer).getByRole('button', { name: 'Continue writing' })).toBeDisabled();
  });

  it('applies an instruction to the selection; Enter sends and Shift+Enter adds a line', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      aiRoute(requests, () => sse(['done', { text: 'x' }])),
    );
    renderPage();
    const view = await openEditor(user);
    const drawer = await openPanel(user);
    select(view, 'quick fox');

    await user.type(
      within(drawer).getByLabelText('Instruction'),
      'Rhyme it{Shift>}{Enter}{/Shift}now',
    );
    expect(requests).toEqual([]);
    await user.keyboard('{Enter}');

    await result();
    expect(requests).toEqual([
      { action: 'custom', text: 'quick fox', instruction: 'Rhyme it\nnow' },
    ]);
  });

  it('applies an instruction to the whole page when nothing is selected', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      aiRoute(requests, () => sse(['done', { text: 'x' }])),
    );
    renderPage();
    const view = await openEditor(user);
    placeCursor(view, 3);
    const drawer = await openPanel(user);

    await user.type(within(drawer).getByLabelText('Instruction'), 'Make it a list{Enter}');

    await result();
    expect(requests).toEqual([{ action: 'custom', text: TEXT, instruction: 'Make it a list' }]);
  });

  it('summarizes the page and puts the summary at the top', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      aiRoute(requests, () => sse(['done', { text: 'A fox jumps.' }])),
    );
    renderPage();
    const view = await openEditor(user);
    const drawer = await openPanel(user);

    await user.click(within(drawer).getByRole('button', { name: 'Summarize' }));
    await user.click(await within(await result()).findByRole('button', { name: 'Accept' }));

    expect(requests).toEqual([{ action: 'summarize', text: TEXT }]);
    expect(view.state.doc.toString()).toBe(`A fox jumps.\n\n${TEXT}`);
  });

  it('checks the grammar of the whole page', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes('teh fox', true),
      aiRoute(requests, () => sse(['done', { text: 'The fox' }])),
    );
    renderPage();
    const view = await openEditor(user);
    const drawer = await openPanel(user);

    await user.click(within(drawer).getByRole('button', { name: 'Check grammar' }));
    await user.click(await within(await result()).findByRole('button', { name: 'Accept' }));

    expect(requests).toEqual([{ action: 'fix_grammar', text: 'teh fox' }]);
    expect(view.state.doc.toString()).toBe('The fox');
  });

  it('formats the whole page with the chosen options', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      aiRoute(requests, () => sse(['done', { text: '## The quick fox jumps.' }])),
    );
    renderPage();
    const view = await openEditor(user);
    const drawer = await openPanel(user);

    await user.click(within(drawer).getByRole('button', { name: 'Format this page' }));
    const dialog = await screen.findByRole('dialog', { name: 'Format this page' });
    await user.click(within(dialog).getByRole('button', { name: 'Emphasis' }));
    await user.click(within(dialog).getByRole('button', { name: 'Tables' }));
    await user.click(within(dialog).getByRole('radio', { name: 'H1' }));
    await user.click(within(dialog).getByRole('button', { name: 'Format' }));
    await user.click(await within(await result()).findByRole('button', { name: 'Accept' }));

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

  it('closing the drawer from any tab stops the request', async () => {
    const user = userEvent.setup();
    let aborted = false;
    const fetchMock = mockApi(...pageRoutes(TEXT, true));
    const handleOthers = fetchMock.getMockImplementation();
    fetchMock.mockImplementation((input, init) => {
      if (typeof input === 'string' && input.endsWith('/ai')) {
        init?.signal?.addEventListener('abort', () => {
          aborted = true;
        });
        return new Promise<Response>(() => undefined);
      }
      if (!handleOthers) throw new Error('no handlers');
      return handleOthers(input, init);
    });
    renderPage();
    const view = await openEditor(user);
    const drawer = await openPanel(user);
    select(view, 'quick fox');
    await user.click(within(drawer).getByRole('button', { name: 'Rewrite' }));
    await result();

    await user.click(within(drawer).getByRole('tab', { name: 'History' }));
    await user.click(within(drawer).getByRole('button', { name: 'Close' }));

    expect(aborted).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('AI result', () => {
  it('streams the answer, shows the changes and applies them as one undo step', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      aiRoute(requests, () =>
        sse(
          ['delta', { text: 'fast ' }],
          ['delta', { text: 'brown fox' }],
          ['done', { text: 'fast brown fox' }],
        ),
      ),
    );
    renderPage();
    const view = await openEditor(user);
    const drawer = await openPanel(user);
    select(view, 'quick fox');

    await user.click(within(drawer).getByRole('button', { name: 'Rewrite' }));

    const panel = await result();
    expect(await within(panel).findByText('Review the changes')).toBeInTheDocument();
    expect(requests).toEqual([{ action: 'improve', text: 'quick fox' }]);
    expect(panel.querySelector('del')).toHaveTextContent('quick');
    expect(panel.querySelector('ins')).toHaveTextContent('fast');
    expect(view.state.doc.toString()).toBe(TEXT);

    await user.click(within(panel).getByRole('button', { name: 'Accept' }));

    expect(view.state.doc.toString()).toBe('The fast brown fox jumps.');
    expect(screen.queryByRole('region', { name: 'AI result' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(view.hasFocus).toBe(true);
    });
    act(() => {
      undo(view);
    });
    expect(view.state.doc.toString()).toBe(TEXT);
  });

  it('leaves focus in the editor when the answer arrives while the user writes', async () => {
    const user = userEvent.setup();
    let stream: ReadableStreamDefaultController<Uint8Array> | null = null;
    const fetchMock = mockApi(...pageRoutes(TEXT, true));
    const handleOthers = fetchMock.getMockImplementation();
    fetchMock.mockImplementation((input, init) => {
      if (typeof input === 'string' && input.endsWith('/ai')) {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            stream = controller;
            controller.enqueue(new TextEncoder().encode('event: delta\ndata: {"text":"fast"}\n\n'));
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

    await user.keyboard('{Control>}j{/Control}');
    await screen.findByRole('menu', { name: 'Selection actions' });
    await user.keyboard('{Home}{ArrowDown}{ArrowRight}');
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Improve' })).toHaveFocus();
    });
    await user.keyboard('{Enter}');
    const panel = await result();
    await within(panel).findByText('fast');
    await waitFor(() => {
      expect(view.hasFocus).toBe(true);
    });

    act(() => {
      stream?.enqueue(new TextEncoder().encode('event: done\ndata: {"text":"fast fox"}\n\n'));
      stream?.close();
    });
    await within(panel).findByText('Review the changes');

    expect(view.hasFocus).toBe(true);
    expect(within(panel).getByRole('button', { name: 'Accept' })).not.toHaveFocus();
  });

  it('rejects the result without changing the text, and retries the same request', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      aiRoute(
        requests,
        () => sse(['done', { text: 'slow fox' }]),
        () => sse(['done', { text: 'sly fox' }]),
      ),
    );
    renderPage();
    const view = await openEditor(user);
    const drawer = await openPanel(user);
    select(view, 'quick fox');
    await user.click(within(drawer).getByRole('button', { name: 'Shorten' }));

    await user.click(await within(await result()).findByRole('button', { name: 'Retry' }));
    const retried = await result();
    expect(await within(retried).findByText('sly')).toBeInTheDocument();
    expect(requests).toEqual([
      { action: 'shorten', text: 'quick fox' },
      { action: 'shorten', text: 'quick fox' },
    ]);

    await user.click(within(retried).getByRole('button', { name: 'Reject' }));

    expect(screen.queryByRole('region', { name: 'AI result' })).not.toBeInTheDocument();
    expect(view.state.doc.toString()).toBe(TEXT);
  });

  it('follows edits made elsewhere but refuses to apply when the text itself changed', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      aiRoute(requests, () => sse(['done', { text: 'Quick fox' }])),
    );
    renderPage();
    const view = await openEditor(user);
    const drawer = await openPanel(user);
    select(view, 'quick fox');
    await user.click(within(drawer).getByRole('button', { name: 'Expand' }));
    const panel = await result();
    await within(panel).findByText('Review the changes');

    act(() => {
      view.dispatch({ changes: { from: 0, insert: 'Intro. ' } });
    });
    await user.click(within(panel).getByRole('button', { name: 'Accept' }));
    expect(view.state.doc.toString()).toBe('Intro. The Quick fox jumps.');

    select(view, 'Quick fox');
    await user.click(within(drawer).getByRole('button', { name: 'Expand' }));
    const second = await result();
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

  it('cancels the request while the answer is written', async () => {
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
    const drawer = await openPanel(user);
    select(view, 'quick fox');
    await user.click(within(drawer).getByRole('button', { name: 'Expand' }));

    const panel = await result();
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
    const drawer = await openPanel(user);
    select(view, 'quick fox');
    await user.click(within(drawer).getByRole('button', { name: 'Shorten' }));

    const panel = await result();
    expect(await within(panel).findByRole('alert')).toHaveTextContent('Try again in 37 s.');
    expect(within(panel).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('writes new text where /ai was typed', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes('Intro\n', true),
      aiRoute(requests, () => sse(['done', { text: 'A new paragraph.' }])),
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
    const drawer = await screen.findByRole('dialog', { name: 'AI assistant' });
    const instruction = within(drawer).getByLabelText('Instruction');
    await waitFor(() => {
      expect(instruction).toHaveFocus();
    });
    expect(within(drawer).getByText('Writing at the cursor')).toBeInTheDocument();
    await user.type(instruction, 'Add a summary{Enter}');
    await user.click(await within(await result()).findByRole('button', { name: 'Accept' }));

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

describe('new subpage', () => {
  const DRAFT = '# Glossary\n\n- **API**: how programs talk';

  function subpageRoutes(created: unknown[], saved: unknown[]): Handler[] {
    const page = withContent(makePage(8, 7, 0, 'Glossary'), '');
    return [
      route('POST', '/api/v1/projects/1/pages', (body) => {
        created.push(body);
        return jsonResponse(201, page);
      }),
      route('PATCH', '/api/v1/pages/8', (body) => {
        saved.push(body);
        return jsonResponse(200, {
          ...page,
          content_md: '- **API**: how programs talk',
          revision: 2,
        });
      }),
      route('GET', '/api/v1/pages/8', () =>
        jsonResponse(200, { ...page, content_md: '- **API**: how programs talk', revision: 2 }),
      ),
    ];
  }

  async function generate(user: User, view: EditorView) {
    const drawer = await openPanel(user);
    await user.click(within(drawer).getByRole('button', { name: 'Generate a subpage' }));
    const instruction = within(drawer).getByLabelText('Instruction');
    await waitFor(() => {
      expect(instruction).toHaveFocus();
    });
    await user.type(instruction, 'A glossary{Enter}');
    const panel = await result();
    await within(panel).findByText('Review the page');
    expect(view.state.doc.toString()).toBe(TEXT);
    return panel;
  }

  it('creates the page under the current one and opens it', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    const created: unknown[] = [];
    const saved: unknown[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      aiRoute(requests, () => sse(['done', { text: DRAFT }])),
      ...subpageRoutes(created, saved),
    );
    renderPage();
    const view = await openEditor(user);

    const panel = await generate(user, view);
    expect(within(panel).getByText(/# Glossary/)).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Create page' }));

    expect(await screen.findByDisplayValue('Glossary', {}, LAZY_EDITOR)).toBeInTheDocument();
    expect(requests).toEqual([{ action: 'generate_page', instruction: 'A glossary', text: TEXT }]);
    expect(created).toEqual([{ title: 'Glossary', parent_id: 7 }]);
    expect(saved).toEqual([{ content_md: '- **API**: how programs talk', base_revision: 1 }]);
  });

  it('discards the draft without creating anything', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    const created: unknown[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      aiRoute(requests, () => sse(['done', { text: DRAFT }])),
      ...subpageRoutes(created, []),
    );
    renderPage();
    const view = await openEditor(user);

    const panel = await generate(user, view);
    await user.click(within(panel).getByRole('button', { name: 'Discard' }));

    expect(screen.queryByRole('region', { name: 'AI result' })).not.toBeInTheDocument();
    expect(created).toEqual([]);
    expect(view.state.doc.toString()).toBe(TEXT);
  });
});

describe('context menu', () => {
  it('replaces the native menu, except with Shift', async () => {
    const user = userEvent.setup();
    mockApi(...pageRoutes(TEXT, true));
    renderPage();
    const view = await openEditor(user);
    select(view, 'quick fox');

    expect(rightClick(view, { shiftKey: true })).toBe(true);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    expect(rightClick(view)).toBe(false);
    const menu = await screen.findByRole('menu', { name: 'Selection actions' });
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Format', 'AI', 'Cut', 'Copy', 'Paste']);
  });

  it('offers writing and blocks without a selection, with Cut and Copy disabled', async () => {
    const user = userEvent.setup();
    mockApi(...pageRoutes(TEXT, true));
    renderPage();
    const view = await openEditor(user);
    placeCursor(view, TEXT.length);

    expect(rightClick(view)).toBe(false);

    const menu = await screen.findByRole('menu', { name: 'Editor actions' });
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Write with AI…', 'Continue writing', 'Insert block', 'Cut', 'Copy', 'Paste']);
    expect(within(menu).getByRole('menuitem', { name: 'Cut' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(within(menu).getByRole('menuitem', { name: 'Copy' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );

    // Submenus are driven by the keyboard: without layout, jsdom cannot keep a submenu open while
    // the pointer moves from its trigger to an item.
    await user.keyboard('{Home}{ArrowDown}{ArrowDown}{ArrowRight}');
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Heading' })).toHaveFocus();
    });
    await user.keyboard('{End}{Enter}');

    await waitFor(() => {
      expect(view.state.doc.toString()).toBe(`${TEXT}\n\n---`);
    });
  });

  it('opens submenus with the arrow keys and closes them with the left arrow or Escape', async () => {
    const user = userEvent.setup();
    mockApi(...pageRoutes(TEXT, true));
    renderPage();
    const view = await openEditor(user);
    select(view, 'quick');

    await user.keyboard('{Control>}j{/Control}');
    await screen.findByRole('menu', { name: 'Selection actions' });
    await user.keyboard('{Home}');
    expect(screen.getByRole('menuitem', { name: 'Format' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Bold' })).toHaveFocus();
    });
    await user.keyboard('{ArrowLeft}');
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Format' })).toHaveFocus();
    });
    expect(screen.queryByRole('menuitem', { name: 'Bold' })).not.toBeInTheDocument();

    await user.keyboard('{ArrowRight}');
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Bold' })).toHaveFocus();
    });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(view.hasFocus).toBe(true);
    });

    await user.keyboard('{Control>}j{/Control}');
    await screen.findByRole('menu', { name: 'Selection actions' });
    await user.keyboard('{Home}{ArrowRight}');
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Bold' })).toHaveFocus();
    });
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(view.state.doc.toString()).toBe('The **quick** fox jumps.');
    });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(view.hasFocus).toBe(true);
    });
  });

  it('runs an AI action from a nested submenu and shows the result in the panel', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      aiRoute(requests, () => sse(['done', { text: 'schneller Fuchs' }])),
    );
    renderPage();
    const view = await openEditor(user);
    select(view, 'quick fox');

    await user.keyboard('{Control>}j{/Control}');
    await screen.findByRole('menu', { name: 'Selection actions' });
    await user.keyboard('{Home}{ArrowDown}{ArrowRight}');
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Improve' })).toHaveFocus();
    });
    await user.keyboard('{End}{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Translate' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'English' })).toHaveFocus();
    });
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');

    const drawer = await screen.findByRole('dialog', { name: 'AI assistant' });
    expect(await within(drawer).findByRole('region', { name: 'AI result' })).toBeInTheDocument();
    expect(requests).toEqual([
      { action: 'translate', text: 'quick fox', options: { language: 'German' } },
    ]);
  });

  it('opens the panel to write at the cursor and continues the text', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      aiRoute(requests, () => sse(['done', { text: 'Then it rests.' }])),
    );
    renderPage();
    const view = await openEditor(user);
    placeCursor(view, TEXT.length);

    rightClick(view);
    await user.click(await screen.findByRole('menuitem', { name: 'Write with AI…' }));
    const drawer = await screen.findByRole('dialog', { name: 'AI assistant' });
    await waitFor(() => {
      expect(within(drawer).getByLabelText('Instruction')).toHaveFocus();
    });
    await user.click(within(drawer).getByRole('button', { name: 'Continue' }));
    await user.click(await within(await result()).findByRole('button', { name: 'Accept' }));

    expect(requests).toEqual([{ action: 'continue', text: TEXT }]);
    expect(view.state.doc.toString()).toBe(`${TEXT}\n\nThen it rests.`);
  });

  it('continues the text from the cursor in one click', async () => {
    const user = userEvent.setup();
    const requests: AiRequest[] = [];
    mockApi(
      ...pageRoutes(TEXT, true),
      aiRoute(requests, () => sse(['done', { text: 'Then it rests.' }])),
    );
    renderPage();
    const view = await openEditor(user);
    placeCursor(view, TEXT.length);

    rightClick(view);
    await user.click(await screen.findByRole('menuitem', { name: 'Continue writing' }));
    await user.click(await within(await result()).findByRole('button', { name: 'Accept' }));

    expect(requests).toEqual([{ action: 'continue', text: TEXT }]);
    expect(view.state.doc.toString()).toBe(`${TEXT}\n\nThen it rests.`);
  });

  it('opens the instruction box for a custom instruction on the selection', async () => {
    const user = userEvent.setup();
    mockApi(...pageRoutes(TEXT, true));
    renderPage();
    const view = await openEditor(user);
    select(view, 'quick fox');

    rightClick(view);
    await screen.findByRole('menu', { name: 'Selection actions' });
    await user.keyboard('{Home}{ArrowDown}{ArrowRight}');
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Improve' })).toHaveFocus();
    });
    await user.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'Custom instruction…' })).toHaveFocus();
    await user.keyboard('{Enter}');

    const drawer = await screen.findByRole('dialog', { name: 'AI assistant' });
    await waitFor(() => {
      expect(within(drawer).getByLabelText('Instruction')).toHaveFocus();
    });
    expect(within(drawer).getByText('quick fox')).toBeInTheDocument();
  });

  it('cuts and pastes through the clipboard as undoable edits', async () => {
    const user = userEvent.setup();
    mockApi(...pageRoutes(TEXT, true));
    renderPage();
    const view = await openEditor(user);
    select(view, 'quick ');

    rightClick(view);
    await user.click(await screen.findByRole('menuitem', { name: 'Cut' }));
    await waitFor(() => {
      expect(view.state.doc.toString()).toBe('The fox jumps.');
    });
    expect(await navigator.clipboard.readText()).toBe('quick ');

    placeCursor(view, 0);
    rightClick(view);
    await user.click(await screen.findByRole('menuitem', { name: 'Paste' }));
    await waitFor(() => {
      expect(view.state.doc.toString()).toBe('quick The fox jumps.');
    });
    act(() => {
      undo(view);
    });
    expect(view.state.doc.toString()).toBe('The fox jumps.');
  });

  it('shows only formatting and blocks when the server has no AI', async () => {
    const user = userEvent.setup();
    mockApi(...pageRoutes(TEXT, false));
    renderPage();
    const view = await openEditor(user);
    select(view, 'quick');

    rightClick(view);

    const menu = await screen.findByRole('menu', { name: 'Selection actions' });
    expect(within(menu).getByRole('menuitem', { name: 'Format' })).toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: 'AI' })).toBeNull();
  });
});
