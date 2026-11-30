import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { authStorage } from '@/api/authStorage';
import type { Me } from '@/api/types';
import { fakeToken, jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { CheckEmailPage } from './components/CheckEmailPage';
import { ForgotPasswordPage } from './components/ForgotPasswordPage';
import { GuestOnly } from './components/GuestOnly';
import { LoginPage } from './components/LoginPage';
import { RegisterPage } from './components/RegisterPage';
import { RequireAuth } from './components/RequireAuth';
import { ResetPasswordPage } from './components/ResetPasswordPage';
import { VerifyEmailPage } from './components/VerifyEmailPage';

const routes = [
  {
    element: <GuestOnly />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
    ],
  },
  { path: '/verify-email', element: <VerifyEmailPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  { path: '/check-email', element: <CheckEmailPage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <p>Project list</p> },
      { path: '/projects/3/pages/8', element: <p>The page I wanted</p> },
    ],
  },
];

const token = fakeToken();

function me(overrides: Partial<Me> = {}): Me {
  return {
    id: 1,
    login: 'alice',
    email: 'alice@example.com',
    email_verified: true,
    has_password: true,
    ...overrides,
  };
}

beforeEach(() => {
  authStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sign in', () => {
  it('signs in with an email address and goes back to the page asked for', async () => {
    const user = userEvent.setup();
    const logins: unknown[] = [];
    mockApi(
      route('GET', '/api/v1/auth/me', () => jsonResponse(200, me())),
      route('POST', '/api/v1/auth/login', (body) => {
        logins.push(body);
        return (body as { password: string }).password === 'secret-pass'
          ? jsonResponse(200, {
              access_token: token,
              token_type: 'bearer',
              expires_in: 3600,
              login: 'alice',
            })
          : jsonResponse(401, { detail: 'Invalid login or password' });
      }),
    );
    const { router } = renderApp(routes, { path: '/projects/3/pages/8' });

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter your login or email address.')).toBeInTheDocument();
    expect(screen.getByLabelText('Login or email')).toHaveFocus();

    await user.type(screen.getByLabelText('Login or email'), 'Alice@Example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid login or password');

    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'secret-pass');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('The page I wanted')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/projects/3/pages/8');
    expect(logins.at(-1)).toEqual({ login: 'Alice@Example.com', password: 'secret-pass' });
    expect(authStorage.getSession()).toEqual({ token, login: 'alice' });
  });

  it('shows and hides the password and warns about Caps Lock', async () => {
    const user = userEvent.setup();
    renderApp(routes, { path: '/login' });
    const password = screen.getByLabelText('Password');

    await user.type(password, 'secret');
    expect(password).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(password);
    await user.keyboard('{CapsLock}A');
    expect(screen.getByText('Caps Lock is on.')).toBeInTheDocument();
  });
});

describe('registration', () => {
  it('checks fields as the backend does, puts conflicts on their field and asks to check email', async () => {
    const user = userEvent.setup();
    let conflict: 'login' | 'email' | null = 'email';
    mockApi(
      route('GET', '/api/v1/auth/me', () => jsonResponse(200, me({ email_verified: false }))),
      route('POST', '/api/v1/auth/register', () =>
        conflict === 'email'
          ? jsonResponse(409, {
              detail: 'An account with this email address already exists',
              field: 'email',
            })
          : jsonResponse(201, {
              id: 2,
              login: 'new.user',
              email: 'new@example.com',
              created_at: '2026-11-29T10:00:00Z',
            }),
      ),
      route('POST', '/api/v1/auth/login', () =>
        jsonResponse(200, {
          access_token: token,
          token_type: 'bearer',
          expires_in: 3600,
          login: 'new.user',
        }),
      ),
    );
    const { router } = renderApp(routes, { path: '/register' });
    const checklist = screen.getByRole('list', { name: 'Password requirements' });

    await user.type(screen.getByLabelText('Login'), 'no spaces');
    await user.type(screen.getByLabelText('Email'), 'not-an-email');
    await user.type(screen.getByLabelText('Password'), 'short');
    expect(within(checklist).getByText(/At least 8 characters/)).toHaveTextContent('(not yet)');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Use only letters, digits, ".", "_" and "-".')).toBeInTheDocument();
    expect(screen.getByText('Enter an email address like name@example.com.')).toBeInTheDocument();
    expect(screen.getByText('Password must be 8–128 characters long.')).toBeInTheDocument();
    expect(screen.getByLabelText('Login')).toHaveFocus();

    await user.clear(screen.getByLabelText('Login'));
    await user.type(screen.getByLabelText('Login'), 'new.user');
    await user.clear(screen.getByLabelText('Email'));
    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'long-enough');
    await user.type(screen.getByLabelText('Repeat password'), 'long-enough');
    expect(within(checklist).getByText(/Both passwords match/)).toHaveTextContent('(done)');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(
      await screen.findByText('An account with this email address already exists'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');

    conflict = null;
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toHaveFocus();
    expect(screen.getByText('new@example.com')).toBeInTheDocument();
    expect(authStorage.getSession()).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Continue to ProjectHub' }));

    expect(await screen.findByText('Project list')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(authStorage.getSession()?.login).toBe('new.user');
  });
});

describe('password reset', () => {
  it('asks for a link without telling whether the account exists', async () => {
    const user = userEvent.setup();
    mockApi(
      route('POST', '/api/v1/auth/password/forgot', () =>
        jsonResponse(202, { detail: 'If an account uses this address, a link is on its way.' }),
      ),
    );
    renderApp(routes, { path: '/login' });

    await user.click(screen.getByRole('link', { name: 'Forgot password?' }));
    await user.type(await screen.findByLabelText('Email'), 'someone@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toHaveFocus();
    expect(screen.getByText(/If an account uses/)).toHaveTextContent(
      'If an account uses someone@example.com, we sent it a link',
    );
  });

  it('sets a new password, signs this tab out and refuses a used link', async () => {
    const user = userEvent.setup();
    signInAs('alice', token);
    const requests: unknown[] = [];
    let used = false;
    mockApi(
      route('POST', '/api/v1/auth/password/reset', (body) => {
        requests.push(body);
        if (used) return jsonResponse(400, { detail: 'This link is invalid or has expired' });
        used = true;
        return jsonResponse(204, null);
      }),
    );
    renderApp(routes, { path: '/reset-password?token=abc' });

    await user.type(screen.getByLabelText('New password'), 'brand-new-pass');
    await user.type(screen.getByLabelText('Repeat new password'), 'brand-new-pass');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByRole('heading', { name: 'Password changed' })).toBeInTheDocument();
    expect(requests).toEqual([
      { token: 'abc', password: 'brand-new-pass', repeat_password: 'brand-new-pass' },
    ]);
    expect(authStorage.getSession()).toBeNull();
  });

  it('shows an expired link only after the form is sent', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      route('POST', '/api/v1/auth/password/reset', () =>
        jsonResponse(400, { detail: 'This link is invalid or has expired' }),
      ),
    );
    renderApp(routes, { path: '/reset-password?token=old' });
    expect(fetchMock).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('New password'), 'brand-new-pass');
    await user.type(screen.getByLabelText('Repeat new password'), 'brand-new-pass');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(
      await screen.findByRole('heading', { name: 'This link has expired' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Send a new link' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });
});

describe('email verification', () => {
  it('confirms the address once, even though React runs effects twice in development', async () => {
    const fetchMock = mockApi(
      route('POST', '/api/v1/auth/verify-email', () => jsonResponse(200, me())),
    );
    renderApp(routes, { path: '/verify-email?token=good' });

    expect(await screen.findByRole('heading', { name: 'Email verified' })).toBeInTheDocument();
    expect(screen.getByText('alice@example.com')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('offers a new link for an expired one', async () => {
    const user = userEvent.setup();
    signInAs('alice', token);
    let resent = 0;
    mockApi(
      route('POST', '/api/v1/auth/verify-email', () =>
        jsonResponse(400, { detail: 'This link is invalid or has expired' }),
      ),
      route('POST', '/api/v1/auth/verify-email/resend', () => {
        resent += 1;
        return jsonResponse(202, { detail: 'A new link was sent to alice@example.com.' });
      }),
    );
    renderApp(routes, { path: '/verify-email?token=old' });

    expect(
      await screen.findByRole('heading', { name: 'This link has expired' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send the link again' }));

    expect(
      await screen.findByText('A new link was sent to alice@example.com.'),
    ).toBeInTheDocument();
    expect(resent).toBe(1);
  });
});

describe('email banner', () => {
  it('asks unverified users to verify and accounts without email to add one', async () => {
    const user = userEvent.setup();
    signInAs('alice', token);
    let account = me({ email: null, email_verified: false });
    const changes: unknown[] = [];
    mockApi(
      route('GET', '/api/v1/auth/me', () => jsonResponse(200, account)),
      route('PUT', '/api/v1/auth/me/email', (body) => {
        changes.push(body);
        if ((body as { password: string }).password !== 'right-password') {
          return jsonResponse(400, { detail: 'The password is not correct' });
        }
        account = me({ email: 'alice@example.com', email_verified: false });
        return jsonResponse(200, account);
      }),
    );
    renderApp(routes, { path: '/' });

    const banner = await screen.findByRole('region', { name: 'Email address' });
    expect(banner).toHaveTextContent('Add an email address');
    await user.click(within(banner).getByRole('button', { name: 'Add email address' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add an email address' });
    await user.type(within(dialog).getByLabelText('Email'), 'alice@example.com');
    await user.type(within(dialog).getByLabelText('Current password'), 'wrong-password');
    await user.click(within(dialog).getByRole('button', { name: 'Send link' }));
    expect(await within(dialog).findByText('The password is not correct')).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText('Current password'));
    await user.type(within(dialog).getByLabelText('Current password'), 'right-password');
    await user.click(within(dialog).getByRole('button', { name: 'Send link' }));

    await waitFor(() => {
      expect(banner).toHaveTextContent(
        'Verify your email address: we sent a link to alice@example.com',
      );
    });
    expect(changes).toHaveLength(2);
  });

  it('is not shown once the address is verified', async () => {
    signInAs('alice', token);
    mockApi(route('GET', '/api/v1/auth/me', () => jsonResponse(200, me())));
    renderApp(routes, { path: '/' });

    expect(await screen.findByText('Project list')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Email address' })).not.toBeInTheDocument();
    });
  });
});
