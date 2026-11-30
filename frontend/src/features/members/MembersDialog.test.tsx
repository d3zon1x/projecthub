import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { Invitation, Member } from '@/api/types';
import { makeMember, makeProject } from '@/test/fixtures';
import { jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { MembersDialog } from './components/MembersDialog';

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderDialog(role: 'owner' | 'participant') {
  const project = makeProject({ id: 1, name: 'Handbook', role });
  return renderApp(
    [
      {
        path: '/projects/1',
        element: <MembersDialog project={project} open onOpenChange={() => undefined} />,
      },
      { path: '/', element: <p>Project list</p> },
    ],
    { path: '/projects/1' },
  );
}

describe('MembersDialog as owner', () => {
  beforeEach(() => {
    signInAs('alice');
  });

  it('adds a member and explains unknown logins and duplicates', async () => {
    const user = userEvent.setup();
    let members: Member[] = [makeMember('alice', 'owner'), makeMember('bob')];
    mockApi(
      route('GET', '/api/v1/projects/1/members', () => jsonResponse(200, members)),
      route('GET', '/api/v1/projects/1/invitations', () => jsonResponse(200, [])),
      route('POST', '/api/v1/projects/1/members', (body) => {
        const { login } = body as { login: string };
        if (login === 'ghost') return jsonResponse(404, { detail: 'Target user not found' });
        if (members.some((member) => member.login === login)) {
          return jsonResponse(409, { detail: 'User is already a member of the project' });
        }
        members = [...members, makeMember(login)];
        return jsonResponse(201, makeMember(login));
      }),
    );
    renderDialog('owner');
    const input = await screen.findByLabelText('Add a member by login or email');

    await user.type(input, 'ghost{Enter}');
    expect(
      await screen.findByText(
        'There is no user with the login “ghost”. To invite someone new, enter their email address.',
      ),
    ).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'bob{Enter}');
    expect(
      await screen.findByText('“bob” is already a member of this project.'),
    ).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'carol{Enter}');
    const list = screen.getByRole('list', { name: 'Project members' });
    expect(await within(list).findByText('carol')).toBeInTheDocument();
    expect(input).toHaveValue('');
  });

  it('invites an email address and manages pending invitations', async () => {
    const user = userEvent.setup();
    let invitations: Invitation[] = [];
    const resent: string[] = [];
    const invitation: Invitation = {
      id: 9,
      email: 'guest@example.com',
      role: 'participant',
      invited_by: 'alice',
      created_at: '2026-11-30T10:00:00Z',
      expires_at: '2026-12-07T10:00:00Z',
      expired: false,
    };
    mockApi(
      route('GET', '/api/v1/projects/1/members', () =>
        jsonResponse(200, [makeMember('alice', 'owner')]),
      ),
      route('GET', '/api/v1/projects/1/invitations', () => jsonResponse(200, invitations)),
      route('POST', '/api/v1/projects/1/invitations', (body) => {
        expect(body).toEqual({ email: 'guest@example.com' });
        invitations = [invitation];
        return jsonResponse(201, { outcome: 'invited', member: null, invitation });
      }),
      route('POST', '/api/v1/projects/1/invitations/9/resend', () => {
        resent.push('9');
        invitations = [{ ...invitation, expired: false }];
        return jsonResponse(200, invitations[0]);
      }),
      route('DELETE', '/api/v1/projects/1/invitations/9', () => {
        invitations = [];
        return jsonResponse(204, null);
      }),
    );
    renderDialog('owner');

    await user.type(
      await screen.findByLabelText('Add a member by login or email'),
      'guest@example.com{Enter}',
    );

    expect(await screen.findByText('Invitation sent to guest@example.com')).toBeInTheDocument();
    const pending = await screen.findByRole('list', { name: 'Pending invitations' });
    expect(within(pending).getByText('guest@example.com')).toBeInTheDocument();
    expect(within(pending).getByText(/Invited by alice · valid until/)).toBeInTheDocument();

    await user.click(within(pending).getByRole('button', { name: 'Resend' }));
    expect(
      await screen.findByText('Invitation sent to guest@example.com again'),
    ).toBeInTheDocument();
    expect(resent).toEqual(['9']);

    await user.click(within(pending).getByRole('button', { name: 'Revoke' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Revoke invitation?' })).getByRole('button', {
        name: 'Revoke',
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('list', { name: 'Pending invitations' })).not.toBeInTheDocument();
    });
  });

  it('can remove participants but not the owner, and reports a server 403', async () => {
    const user = userEvent.setup();
    mockApi(
      route('GET', '/api/v1/projects/1/members', () =>
        jsonResponse(200, [makeMember('alice', 'owner'), makeMember('bob')]),
      ),
      route('GET', '/api/v1/projects/1/invitations', () => jsonResponse(200, [])),
      route('DELETE', '/api/v1/projects/1/members/bob', () =>
        jsonResponse(403, { detail: 'Only the project owner can remove other members' }),
      ),
    );
    renderDialog('owner');

    expect(await screen.findByRole('button', { name: 'Remove bob' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove alice' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leave project' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove bob' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Remove member?' })).getByRole('button', {
        name: 'Remove',
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only the project owner can remove other members',
    );
  });
});

describe('MembersDialog as participant', () => {
  beforeEach(() => {
    signInAs('bob');
  });

  it('hides owner actions and lets the participant leave', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(
      route('GET', '/api/v1/projects/1/members', () =>
        jsonResponse(200, [makeMember('alice', 'owner'), makeMember('bob')]),
      ),
      route('DELETE', '/api/v1/projects/1/members/bob', () => jsonResponse(204, null)),
      route('GET', '/api/v1/projects', () => jsonResponse(200, [])),
    );
    const { router } = renderDialog('participant');

    expect(await screen.findByText('(you)')).toBeInTheDocument();
    expect(screen.queryByLabelText('Add a member by login or email')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/v1/projects/1/invitations', expect.anything());
    expect(screen.queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Leave project' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Leave project?' })).getByRole('button', {
        name: 'Leave project',
      }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/projects/1/members/bob',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});
