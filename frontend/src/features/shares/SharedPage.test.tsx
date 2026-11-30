import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { SharedPage } from '@/api/types';
import { routes } from '@/app/routes';
import { jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The shared page route is loaded on demand, which can be slow while the whole suite runs. */
const LAZY_ROUTE = { timeout: 5000 };

const PAGES: SharedPage['pages'] = [
  { id: 10, parent_id: null, title: 'Guide', position: 0 },
  { id: 11, parent_id: 10, title: 'Setup', position: 1 },
  { id: 12, parent_id: 10, title: 'Usage', position: 0 },
  { id: 13, parent_id: 11, title: 'Details', position: 0 },
];

function sharedPage(id: number, title: string, content: string): SharedPage {
  return {
    root_page_id: 10,
    page: { id, title, content_md: content, updated_at: '2026-11-20T10:00:00Z' },
    pages: PAGES,
  };
}

describe('Shared page', () => {
  it('shows the page read-only without signing in, with public attachment URLs', async () => {
    const tokens: (string | null)[] = [];
    mockApi(
      route('GET', '/api/v1/public/shares/abc', (_body, token) => {
        tokens.push(token);
        return jsonResponse(
          200,
          sharedPage(
            10,
            'Guide',
            '# Welcome\n\n![Diagram](/api/v1/attachments/7)\n\n[Notes](/api/v1/attachments/8)',
          ),
        );
      }),
    );
    renderApp(routes, { path: '/s/abc' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Guide' }, LAZY_ROUTE),
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(screen.getByText('Read-only')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Diagram' })).toHaveAttribute(
      'src',
      '/api/v1/public/shares/abc/attachments/7',
    );
    expect(screen.getByRole('link', { name: 'Notes' })).toHaveAttribute(
      'href',
      '/api/v1/public/shares/abc/attachments/8',
    );
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    expect(tokens).toEqual([null]);
  });

  it('sends no token even when someone is signed in on this device', async () => {
    signInAs('alice');
    const tokens: (string | null)[] = [];
    mockApi(
      route('GET', '/api/v1/public/shares/abc', (_body, token) => {
        tokens.push(token);
        return jsonResponse(200, sharedPage(10, 'Guide', 'Text'));
      }),
    );
    renderApp(routes, { path: '/s/abc' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Guide' }, LAZY_ROUTE),
    ).toBeInTheDocument();
    expect(tokens).toEqual([null]);
  });

  it('navigates between the subpages the link includes', async () => {
    const user = userEvent.setup();
    mockApi(
      route('GET', '/api/v1/public/shares/abc', () =>
        jsonResponse(200, sharedPage(10, 'Guide', 'Start here.')),
      ),
      route('GET', '/api/v1/public/shares/abc/pages/11', () =>
        jsonResponse(200, sharedPage(11, 'Setup', 'Install it.')),
      ),
    );
    const { router } = renderApp(routes, { path: '/s/abc' });

    const subpages = await screen.findByRole('navigation', { name: 'Subpages' }, LAZY_ROUTE);
    expect([...subpages.querySelectorAll('a')].map((link) => link.textContent)).toEqual([
      'Usage',
      'Setup',
    ]);

    await user.click(screen.getByRole('link', { name: 'Setup' }));

    expect(await screen.findByText('Install it.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/s/abc/11');
    const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(breadcrumb).toHaveTextContent('Guide/Setup');
    expect(screen.getByRole('link', { name: 'Details' })).toHaveAttribute('href', '/s/abc/13');

    await user.click(screen.getByRole('link', { name: 'Guide' }));
    expect(await screen.findByText('Start here.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/s/abc');
  });

  it('says the link is not available when the server does not know it', async () => {
    mockApi(
      route('GET', '/api/v1/public/shares/gone', () =>
        jsonResponse(404, { detail: 'Shared page not found' }),
      ),
    );
    renderApp(routes, { path: '/s/gone' });

    expect(
      await screen.findByText('This link is not available', {}, LAZY_ROUTE),
    ).toBeInTheDocument();
  });

  it('does not ask the server about a malformed page id', async () => {
    const fetchMock = mockApi();
    renderApp(routes, { path: '/s/abc/not-a-page' });

    expect(
      await screen.findByText('This link is not available', {}, LAZY_ROUTE),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks to wait when the link was opened too often', async () => {
    mockApi(
      route('GET', '/api/v1/public/shares/abc', () =>
        jsonResponse(429, { detail: 'Too many requests. Try again later.' }),
      ),
    );
    renderApp(routes, { path: '/s/abc' });

    expect(await screen.findByText('Too many requests', {}, LAZY_ROUTE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
