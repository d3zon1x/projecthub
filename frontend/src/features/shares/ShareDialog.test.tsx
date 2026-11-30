import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { ShareLink, ShareLinkCreateRequest } from '@/api/types';
import { jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { ShareDialog } from './components/ShareDialog';

afterEach(() => {
  vi.unstubAllGlobals();
});

function makeLink(id: number, overrides: Partial<ShareLink> = {}): ShareLink {
  return {
    id,
    page_id: 5,
    include_subpages: false,
    created_by: 'alice',
    created_at: new Date().toISOString(),
    expires_at: null,
    ...overrides,
  };
}

function renderDialog() {
  return renderApp(
    [
      {
        path: '/',
        element: <ShareDialog pageId={5} pageTitle="Setup" open onOpenChange={() => undefined} />,
      },
    ],
    { path: '/' },
  );
}

describe('ShareDialog', () => {
  beforeEach(() => {
    signInAs('alice');
  });

  it('creates a link with the chosen options and shows it once to copy', async () => {
    const user = userEvent.setup();
    let links: ShareLink[] = [];
    const requests: ShareLinkCreateRequest[] = [];
    mockApi(
      route('GET', '/api/v1/pages/5/shares', () => jsonResponse(200, links)),
      route('POST', '/api/v1/pages/5/shares', (body) => {
        const request = body as ShareLinkCreateRequest;
        requests.push(request);
        const link = makeLink(1, {
          include_subpages: request.include_subpages,
          expires_at: request.expires_at ?? null,
        });
        links = [link];
        return jsonResponse(201, { ...link, token: 'secret-token' });
      }),
    );
    renderDialog();
    expect(await screen.findByText('No active links.')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'With subpages' }));
    await user.click(screen.getByRole('radio', { name: '7 days' }));
    await user.click(screen.getByRole('button', { name: 'Create link' }));

    const url = await screen.findByLabelText('New link');
    expect(url).toHaveValue(`${window.location.origin}/s/secret-token`);
    expect(screen.getByText(/it is shown only once/)).toBeInTheDocument();
    expect(requests).toHaveLength(1);
    expect(requests[0]?.include_subpages).toBe(true);
    const expires = Date.parse(requests[0]?.expires_at ?? '');
    expect(expires - Date.now()).toBeGreaterThan(6.9 * 24 * 3600 * 1000);
    expect(expires - Date.now()).toBeLessThanOrEqual(7 * 24 * 3600 * 1000);

    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/s/secret-token`);

    const list = await screen.findByRole('list', { name: 'Active links' });
    expect(within(list).getByText('Page with subpages')).toBeInTheDocument();
    expect(within(list).getByText(/Created by alice just now · expires/)).toBeInTheDocument();
    expect(within(list).queryByText(/secret-token/)).not.toBeInTheDocument();
  });

  it('revokes a link after confirmation', async () => {
    const user = userEvent.setup();
    let links = [makeLink(1), makeLink(2, { include_subpages: true, created_by: null })];
    const revoked: string[] = [];
    mockApi(
      route('GET', '/api/v1/pages/5/shares', () => jsonResponse(200, links)),
      (request) => {
        if (request.method !== 'DELETE') return undefined;
        revoked.push(request.url);
        links = links.filter((link) => !request.url.endsWith(`/${link.id}`));
        return jsonResponse(204, null);
      },
    );
    renderDialog();
    const list = await screen.findByRole('list', { name: 'Active links' });
    expect(within(list).getByText(/Created by a former member/)).toBeInTheDocument();

    const [firstRevoke] = within(list).getAllByRole('button', { name: 'Revoke link' });
    if (!firstRevoke) throw new Error('No revoke button');
    await user.click(firstRevoke);
    await user.click(await screen.findByRole('button', { name: 'Revoke' }));

    await waitFor(() => {
      expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    });
    expect(revoked).toEqual(['/api/v1/pages/5/shares/1']);
    expect(within(list).getByText('Page with subpages')).toBeInTheDocument();
  });

  it('explains why a link could not be created', async () => {
    const user = userEvent.setup();
    mockApi(
      route('GET', '/api/v1/pages/5/shares', () => jsonResponse(200, [])),
      route('POST', '/api/v1/pages/5/shares', () =>
        jsonResponse(404, { detail: 'Page not found' }),
      ),
    );
    renderDialog();

    await user.click(await screen.findByRole('button', { name: 'Create link' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Page not found');
    expect(screen.queryByLabelText('New link')).not.toBeInTheDocument();
  });
});
