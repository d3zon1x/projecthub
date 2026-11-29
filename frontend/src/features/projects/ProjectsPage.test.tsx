import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { Project } from '@/api/types';
import { makeProject } from '@/test/fixtures';
import { jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { ProjectsPage } from './components/ProjectsPage';

const routes = [
  { path: '/', element: <ProjectsPage /> },
  { path: '/projects/:projectId', element: <p>Workspace</p> },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  signInAs('alice');
});

describe('ProjectsPage', () => {
  it('shows an empty state when the user has no projects', async () => {
    mockApi(route('GET', '/api/v1/projects', () => jsonResponse(200, [])));
    renderApp(routes);

    expect(await screen.findByText('No projects yet')).toBeInTheDocument();
  });

  it('lists projects with roles and offers Delete only to the owner', async () => {
    const user = userEvent.setup();
    mockApi(
      route('GET', '/api/v1/projects', () =>
        jsonResponse(200, [
          makeProject({ id: 1, name: 'Handbook', role: 'owner' }),
          makeProject({ id: 2, name: 'Shared notes', role: 'participant', description: '' }),
        ]),
      ),
    );
    renderApp(routes);

    const list = await screen.findByRole('list', { name: 'Projects' });
    const [owned, shared] = within(list).getAllByRole('listitem');
    expect(owned).toHaveTextContent('Handbook');
    expect(owned).toHaveTextContent('Owner');
    expect(shared).toHaveTextContent('Participant');
    expect(shared).toHaveTextContent('No description');

    await user.click(screen.getByRole('button', { name: 'Actions for Shared notes' }));
    expect(screen.getByRole('menuitem', { name: 'Members' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('creates a project and opens it', async () => {
    const user = userEvent.setup();
    const created = makeProject({ id: 9, name: 'Roadmap' });
    const fetchMock = mockApi(
      route('GET', '/api/v1/projects', () => jsonResponse(200, [makeProject()])),
      route('POST', '/api/v1/projects', () => jsonResponse(201, created)),
    );
    const { router } = renderApp(routes);

    await user.click(await screen.findByRole('button', { name: 'New project' }));
    const dialog = screen.getByRole('dialog', { name: 'New project' });
    await user.click(within(dialog).getByRole('button', { name: 'Create project' }));
    expect(within(dialog).getByText('Enter a project name.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Name'), '  Roadmap ');
    await user.click(within(dialog).getByRole('button', { name: 'Create project' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/projects/9');
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/projects',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ name: 'Roadmap', description: '' }),
      }),
    );
  });

  it('deletes a project after confirmation', async () => {
    const user = userEvent.setup();
    let projects: Project[] = [makeProject({ id: 1, name: 'Old project' })];
    mockApi(
      route('GET', '/api/v1/projects', () => jsonResponse(200, projects)),
      route('DELETE', '/api/v1/projects/1', () => {
        projects = [];
        return jsonResponse(204, null);
      }),
    );
    renderApp(routes);

    await user.click(await screen.findByRole('button', { name: 'Actions for Old project' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete project?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete project' }));

    expect(await screen.findByText('No projects yet')).toBeInTheDocument();
    expect(screen.getByText('Project “Old project” deleted')).toBeInTheDocument();
  });
});
