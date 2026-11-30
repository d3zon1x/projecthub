import { useMutation, useQuery } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';

import { http } from '@/api/client';
import { ProjectContext } from '@/features/projects/projectContext';
import { makePage, makeProject, withContent } from '@/test/fixtures';
import { fakeToken, jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { PageEditor } from '../editor/components/PageEditor';
import { RequireAuth } from './components/RequireAuth';

const AUTH_KEY = 'projecthub.auth';
const aliceToken = fakeToken('alice', 1);

/** What another tab does: write the shared storage, then the browser fires `storage` here. */
function otherTabWrites(value: string | null) {
  act(() => {
    if (value === null) localStorage.removeItem(AUTH_KEY);
    else localStorage.setItem(AUTH_KEY, value);
    window.dispatchEvent(new StorageEvent('storage', { key: AUTH_KEY, newValue: value }));
  });
}

const session = (login: string, token: string) => JSON.stringify({ token, login });

function Notes() {
  const notes = useQuery({ queryKey: ['notes'], queryFn: () => http.json<string[]>('/notes') });
  const save = useMutation({
    mutationFn: () => http.json('/notes', { method: 'POST', body: { text: 'mine' } }),
  });
  return (
    <div>
      <p>{notes.data?.join(', ')}</p>
      <button
        type="button"
        onClick={() => {
          save.mutate();
        }}
      >
        Save
      </button>
      {save.isError && <p>Save refused: {save.error.message}</p>}
    </div>
  );
}

function renderNotes() {
  return renderApp([{ element: <RequireAuth />, children: [{ path: '/', element: <Notes /> }] }]);
}

function mockNotes() {
  return mockApi(
    route('GET', '/api/v1/notes', () => jsonResponse(200, ['alice note'])),
    route('POST', '/api/v1/notes', () => jsonResponse(201, {})),
  );
}

const posts = (fetchMock: ReturnType<typeof mockApi>) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');

beforeEach(() => {
  signInAs('alice', aliceToken);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a session change in another tab', () => {
  it('stops requests, clears cached data and blocks the tab when another user signs in', async () => {
    // The dialog blocks pointer input; the click stands in for a save started in the background.
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const fetchMock = mockNotes();
    const { queryClient } = renderNotes();
    expect(await screen.findByText('alice note')).toBeInTheDocument();

    otherTabWrites(session('bob', fakeToken('bob', 2)));

    expect(
      await screen.findByRole('dialog', {
        name: 'Signed in as another account in a different tab',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Save', hidden: true }));
    await waitFor(() => {
      expect(screen.getByText(/Save refused/)).toBeInTheDocument();
    });
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it('blocks the tab when the user signed out in another tab', async () => {
    mockNotes();
    renderNotes();
    await screen.findByText('alice note');

    otherTabWrites(null);

    expect(
      await screen.findByRole('dialog', { name: 'Signed out in a different tab' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in again' })).toBeInTheDocument();
  });

  it('keeps working when the same user signs in again in another tab', async () => {
    const user = userEvent.setup();
    const fetchMock = mockNotes();
    renderNotes();
    await screen.findByText('alice note');

    const fresh = fakeToken('alice-fresh', 1);
    otherTabWrites(session('alice', fresh));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(posts(fetchMock)).toHaveLength(1);
    });
    expect(new Headers(posts(fetchMock)[0]?.[1]?.headers).get('Authorization')).toBe(
      `Bearer ${fresh}`,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("never sends another user's token, even before the storage event arrives", async () => {
    const user = userEvent.setup();
    const fetchMock = mockNotes();
    renderNotes();
    await screen.findByText('alice note');

    localStorage.setItem(AUTH_KEY, session('bob', fakeToken('bob', 2)));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/Save refused/)).toBeInTheDocument();
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it('keeps the unsaved draft for its owner and lets the tab close without a prompt', async () => {
    const user = userEvent.setup();
    const page = withContent(makePage(7, null, 0, 'Plan', { revision: 3 }), 'Text');
    mockApi(
      route('GET', '/api/v1/projects/1/pages', () => jsonResponse(200, [page])),
      route('GET', '/api/v1/projects/1/members', () => jsonResponse(200, [])),
    );
    renderApp([
      {
        element: <RequireAuth />,
        children: [
          {
            path: '/',
            element: (
              <ProjectContext value={makeProject()}>
                <PageEditor page={page} isNew={false} />
              </ProjectContext>
            ),
          },
        ],
      },
    ]);

    await user.type(screen.getByRole('textbox', { name: 'Page title' }), ' draft');
    otherTabWrites(session('bob', fakeToken('bob', 2)));
    await screen.findByRole('dialog', { name: 'Signed in as another account in a different tab' });

    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(localStorage.getItem('projecthub.draft.1.7.3')).toContain('Plan draft');
    expect(Object.keys(localStorage).some((key) => key.startsWith('projecthub.draft.2.'))).toBe(
      false,
    );
  });
});
