import type { RouteObject } from 'react-router';

import { GuestOnly } from '@/features/auth/components/GuestOnly';
import { LoginPage } from '@/features/auth/components/LoginPage';
import { RegisterPage } from '@/features/auth/components/RegisterPage';
import { RequireAuth } from '@/features/auth/components/RequireAuth';
import { ProjectHome } from '@/features/projects/components/ProjectHome';
import { ProjectsPage } from '@/features/projects/components/ProjectsPage';

import { WorkspaceLayout } from './layouts/WorkspaceLayout';
import { NotFoundPage } from './routes/NotFoundPage';

export const routes: RouteObject[] = [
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
      { path: '/', element: <ProjectsPage /> },
      {
        path: '/projects/:projectId',
        element: <WorkspaceLayout />,
        children: [{ index: true, element: <ProjectHome /> }],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
];
