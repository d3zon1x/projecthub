import { screen, waitFor } from '@testing-library/react';

import { authStorage } from '@/api/authStorage';
import { fakeToken, jsonResponse, mockApi, route } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { GoogleCompletePage } from './components/GoogleCompletePage';
import { GuestOnly } from './components/GuestOnly';
import { LoginPage } from './components/LoginPage';
import { RegisterPage } from './components/RegisterPage';
import { RequireAuth } from './components/RequireAuth';

const routes = [
  {
    element: <GuestOnly />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
    ],
  },
  { path: '/auth/google/complete', element: <GoogleCompletePage /> },
  {
    element: <RequireAuth />,
    children: [{ path: '/projects/3', element: <p>Project 3</p> }],
  },
];

const features = (google: boolean) =>
  route('GET', '/api/v1/features', () => jsonResponse(200, { ai: false, google }));

beforeEach(() => {
  authStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Continue with Google', () => {
  it('starts at the API and comes back to the page asked for', async () => {
    mockApi(features(true));
    renderApp(routes, { path: '/projects/3' });

    const link = await screen.findByRole('link', { name: 'Continue with Google' });

    expect(link).toHaveAttribute('href', '/api/v1/auth/google/start?redirect=%2Fprojects%2F3');
  });

  it('is hidden when the server has no Google client', async () => {
    mockApi(features(false));
    renderApp(routes, { path: '/register' });

    expect(await screen.findByRole('heading', { name: 'Create an account' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Continue with Google' })).not.toBeInTheDocument();
    });
  });

  it('explains why a Google sign-in came back without success', async () => {
    mockApi(features(true));
    renderApp(routes, { path: '/login?google_error=cancelled' });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Signing in with Google was cancelled.',
    );
  });
});

describe('finishing a Google sign-in', () => {
  it('trades the code once, signs in and replaces the history entry', async () => {
    const token = fakeToken('google', 7);
    const fetchMock = mockApi(
      route('POST', '/api/v1/auth/google/exchange', (body) => {
        expect(body).toEqual({ code: 'one-time' });
        return jsonResponse(200, {
          access_token: token,
          token_type: 'bearer',
          expires_in: 3600,
          login: 'alice',
          redirect: '/projects/3',
        });
      }),
      route('GET', '/api/v1/auth/me', () =>
        jsonResponse(200, {
          id: 7,
          login: 'alice',
          email: 'alice@example.com',
          email_verified: true,
          has_password: false,
        }),
      ),
    );
    const { router } = renderApp(routes, { path: '/auth/google/complete?code=one-time' });

    expect(await screen.findByText('Project 3')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/projects/3');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(authStorage.getSession()).toEqual({ token, login: 'alice' });
    const exchanges = fetchMock.mock.calls.filter(
      ([url]) => typeof url === 'string' && url.endsWith('/exchange'),
    );
    expect(exchanges).toHaveLength(1);
  });

  it('says when the code is no longer valid', async () => {
    mockApi(
      route('POST', '/api/v1/auth/google/exchange', () =>
        jsonResponse(400, {
          detail: 'This sign-in has expired. Start again with “Continue with Google”.',
        }),
      ),
    );
    renderApp(routes, { path: '/auth/google/complete?code=used' });

    expect(
      await screen.findByRole('heading', { name: 'Signing in did not finish' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/This sign-in has expired/)).toBeInTheDocument();
    expect(authStorage.getSession()).toBeNull();
  });
});
