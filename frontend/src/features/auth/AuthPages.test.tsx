import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { authStorage } from '@/api/authStorage';
import { fakeToken, jsonResponse, mockApi, route } from '@/test/http';
import { renderApp } from '@/test/renderApp';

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
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <p>Project list</p> },
      { path: '/projects/3/pages/8', element: <p>The page I wanted</p> },
    ],
  },
];

const token = fakeToken();

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sign in', () => {
  it('sends signed-out users to sign in and back to the page they asked for', async () => {
    const user = userEvent.setup();
    mockApi(
      route('POST', '/api/v1/auth/login', (body) =>
        (body as { password: string }).password === 'secret-pass'
          ? jsonResponse(200, { access_token: token, token_type: 'bearer', expires_in: 3600 })
          : jsonResponse(401, { detail: 'Invalid login or password' }),
      ),
    );
    const { router } = renderApp(routes, { path: '/projects/3/pages/8' });

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter your login.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Login'), 'alice');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid login or password');

    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'secret-pass');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('The page I wanted')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/projects/3/pages/8');
    expect(authStorage.getSession()).toEqual({ token, login: 'alice' });
  });
});

describe('registration', () => {
  it('validates like the backend, shows server conflicts and signs the new user in', async () => {
    const user = userEvent.setup();
    let taken = true;
    mockApi(
      route('POST', '/api/v1/auth/register', () =>
        taken
          ? jsonResponse(409, { detail: 'User with this login already exists' })
          : jsonResponse(201, { id: 2, login: 'new.user', created_at: '2026-11-29T10:00:00Z' }),
      ),
      route('POST', '/api/v1/auth/login', () =>
        jsonResponse(200, { access_token: token, token_type: 'bearer', expires_in: 3600 }),
      ),
    );
    const { router } = renderApp(routes, { path: '/register' });

    await user.type(screen.getByLabelText('Login'), 'no spaces');
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.type(screen.getByLabelText('Repeat password'), 'other');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Use only letters, digits, ".", "_" and "-".')).toBeInTheDocument();
    expect(screen.getByText('Password must be 8–128 characters long.')).toBeInTheDocument();
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Login'));
    await user.type(screen.getByLabelText('Login'), 'new.user');
    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'long-enough');
    await user.clear(screen.getByLabelText('Repeat password'));
    await user.type(screen.getByLabelText('Repeat password'), 'long-enough');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'User with this login already exists',
    );

    taken = false;
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    expect(authStorage.getSession()?.login).toBe('new.user');
  });
});
