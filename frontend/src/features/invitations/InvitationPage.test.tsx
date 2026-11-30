import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { authStorage } from '@/api/authStorage';
import type { InvitationPreview, Me } from '@/api/types';
import { GuestOnly } from '@/features/auth/components/GuestOnly';
import { LoginPage } from '@/features/auth/components/LoginPage';
import { RegisterPage } from '@/features/auth/components/RegisterPage';
import { fakeToken, jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { InvitationPage } from './components/InvitationPage';

const routes = [
  {
    element: <GuestOnly />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
    ],
  },
  { path: '/invite', element: <InvitationPage /> },
  { path: '/projects/:projectId', element: <p>Project opened</p> },
];

const PREVIEW: InvitationPreview = {
  project_name: 'Team handbook',
  invited_by: 'alice',
  email: 'guest@example.com',
  expires_at: '2026-12-07T10:00:00Z',
};

const previewRoute = route('GET', '/api/v1/invitations/tok', () => jsonResponse(200, PREVIEW));

function me(email: string | null): Me {
  return { id: 5, login: 'guest', email, email_verified: true, has_password: true };
}

beforeEach(() => {
  authStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('invitation page', () => {
  it('signs a new user up with the invited address and brings them back to accept', async () => {
    const user = userEvent.setup();
    const registrations: unknown[] = [];
    const token = fakeToken('new', 5);
    mockApi(
      previewRoute,
      route('GET', '/api/v1/auth/me', () => jsonResponse(200, me('guest@example.com'))),
      route('POST', '/api/v1/auth/register', (body) => {
        registrations.push(body);
        return jsonResponse(201, {
          id: 5,
          login: 'guest',
          email: 'guest@example.com',
          created_at: '',
        });
      }),
      route('POST', '/api/v1/auth/login', () =>
        jsonResponse(200, {
          access_token: token,
          token_type: 'bearer',
          expires_in: 3600,
          login: 'guest',
        }),
      ),
      route('POST', '/api/v1/invitations/tok/accept', () => jsonResponse(200, { project_id: 4 })),
    );
    const { router } = renderApp(routes, { path: '/invite?token=tok' });

    expect(
      await screen.findByRole('heading', { name: 'Join “Team handbook”' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/alice invited/)).toHaveTextContent(
      'alice invited guest@example.com to work on this project.',
    );
    await user.click(screen.getByRole('link', { name: 'Create an account' }));

    const email = await screen.findByLabelText('Email');
    await waitFor(() => {
      expect(email).toHaveValue('guest@example.com');
    });
    expect(email).toHaveAttribute('readonly');
    await user.type(screen.getByLabelText('Login'), 'guest');
    await user.type(screen.getByLabelText('Password'), 'long-enough');
    await user.type(screen.getByLabelText('Repeat password'), 'long-enough');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await user.click(await screen.findByRole('button', { name: 'Accept and open the project' }));

    expect(await screen.findByText('Project opened')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/projects/4');
    expect(registrations).toEqual([
      {
        login: 'guest',
        email: 'guest@example.com',
        password: 'long-enough',
        repeat_password: 'long-enough',
        invitation_token: 'tok',
      },
    ]);
  });

  it('offers to switch accounts when another account is signed in', async () => {
    const user = userEvent.setup();
    signInAs('bob');
    mockApi(
      previewRoute,
      route('GET', '/api/v1/auth/me', () => jsonResponse(200, me('bob@example.com'))),
    );
    const { router } = renderApp(routes, { path: '/invite?token=tok' });

    expect(await screen.findByText(/You are signed in as/)).toHaveTextContent(
      'You are signed in as guest (bob@example.com).',
    );
    expect(screen.queryByRole('button', { name: 'Accept and open the project' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Sign out and continue' }));

    expect(await screen.findByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register?invitation=tok',
    );
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(router.state.location.pathname).toBe('/invite');
    expect(authStorage.getSession()).toBeNull();
  });

  it('says when the invitation is no longer valid', async () => {
    mockApi(
      route('GET', '/api/v1/invitations/old', () =>
        jsonResponse(404, { detail: 'This invitation is no longer valid' }),
      ),
    );
    renderApp(routes, { path: '/invite?token=old' });

    expect(
      await screen.findByRole('heading', { name: 'This invitation is no longer valid' }),
    ).toBeInTheDocument();
  });
});
