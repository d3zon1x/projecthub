import { useMutation } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

import { authStorage } from '@/api/authStorage';
import { http } from '@/api/client';
import { abandonSession } from '@/api/session';
import { fakeToken, jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { LoginPage } from './components/LoginPage';
import { RequireAuth } from './components/RequireAuth';

const expiredToken = fakeToken('expired');
const freshToken = fakeToken('fresh');

/** Stands in for any screen with unsaved local state, such as the editor. */
function DraftScreen() {
  const [text, setText] = useState('');
  const save = useMutation({
    mutationFn: (content: string) =>
      http.json<{ saved: string }>('/notes/1', { method: 'PUT', body: { content } }),
  });
  return (
    <div>
      <textarea
        aria-label="Draft"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      <button
        type="button"
        onClick={() => {
          save.mutate(text);
        }}
      >
        Save
      </button>
      {save.isSuccess && <p>Saved: {save.data.saved}</p>}
      {save.isError && <p>Save failed</p>}
    </div>
  );
}

const routes = [
  { element: <RequireAuth />, children: [{ path: '/', element: <DraftScreen /> }] },
  { path: '/login', element: <LoginPage /> },
];

function mockBackend() {
  return mockApi(
    route('PUT', '/api/v1/notes/1', (body, token) =>
      token === freshToken
        ? jsonResponse(200, { saved: (body as { content: string }).content })
        : jsonResponse(401, { detail: 'Token expired' }),
    ),
    route('POST', '/api/v1/auth/login', (body) =>
      (body as { password: string }).password === 'right-password'
        ? jsonResponse(200, {
            access_token: freshToken,
            token_type: 'bearer',
            expires_in: 3600,
            login: 'alice',
          })
        : jsonResponse(401, { detail: 'Invalid login or password' }),
    ),
  );
}

afterEach(() => {
  abandonSession();
  vi.unstubAllGlobals();
});

describe('session expiry', () => {
  it('keeps the screen state, asks to sign in again and retries the failed request', async () => {
    const user = userEvent.setup();
    const fetchMock = mockBackend();
    signInAs('alice', expiredToken);
    renderApp(routes);

    await user.type(screen.getByLabelText('Draft'), 'unsaved paragraph');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const dialog = await screen.findByRole('dialog', { name: 'Session expired, sign in again' });
    expect(within(dialog).getByLabelText('Login')).toHaveValue('alice');

    await user.type(within(dialog).getByLabelText('Password'), 'right-password');
    await user.click(within(dialog).getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Saved: unsaved paragraph')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Draft')).toHaveValue('unsaved paragraph');
    expect(authStorage.getToken()).toBe(freshToken);
    const saveCalls = fetchMock.mock.calls.filter(([url]) => url === '/api/v1/notes/1');
    expect(saveCalls).toHaveLength(2);
  });

  it('stays open on a wrong password and fails the request after signing out', async () => {
    const user = userEvent.setup();
    mockBackend();
    signInAs('alice', expiredToken);
    const { router } = renderApp(routes);

    await user.click(screen.getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Password'), 'wrong-password');
    await user.click(within(dialog).getByRole('button', { name: 'Sign in' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Invalid login or password');

    await user.click(within(dialog).getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(authStorage.getToken()).toBeNull();
  });
});
