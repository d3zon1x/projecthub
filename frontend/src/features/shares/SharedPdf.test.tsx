import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { SharedPage } from '@/api/types';
import { routes } from '@/app/routes';
import { jsonResponse, mockApi, route } from '@/test/http';
import { renderApp } from '@/test/renderApp';

/** The shared page is a lazy route, which can take seconds to load while the whole suite runs. */
const LAZY_ROUTE = { timeout: 5000 };

afterEach(() => {
  vi.unstubAllGlobals();
});

const SHARED: SharedPage = {
  root_page_id: 10,
  page: { id: 10, title: 'Guide', content_md: 'Text', updated_at: '2026-11-20T10:00:00Z' },
  pages: [
    { id: 10, parent_id: null, title: 'Guide', position: 0 },
    { id: 11, parent_id: 10, title: 'Setup', position: 0 },
  ],
};

describe('shared page PDF download', () => {
  it('offers this page or with subpages, and fetches the right PDF without signing in', async () => {
    const user = userEvent.setup();
    const requested: string[] = [];
    mockApi(
      route('GET', '/api/v1/public/shares/abc', () => jsonResponse(200, SHARED)),
      (request) => {
        if (!request.url.includes('/export.pdf')) return undefined;
        requested.push(request.url);
        expect(request.token).toBeNull();
        return new Response(new Blob(['%PDF-1.7'], { type: 'application/pdf' }), {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="Guide.pdf"',
          },
        });
      },
    );
    renderApp(routes, { path: '/s/abc' });

    await user.click(await screen.findByRole('button', { name: 'Download PDF' }, LAZY_ROUTE));
    const menu = await screen.findByRole('menu');
    await user.click(within(menu).getByRole('menuitem', { name: 'This page and its subpages' }));

    await vi.waitFor(() => {
      expect(requested).toHaveLength(1);
    });
    expect(requested[0]).toContain('/api/v1/public/shares/abc/export.pdf?');
    expect(requested[0]).toContain('include_subpages=true');
  });
});
