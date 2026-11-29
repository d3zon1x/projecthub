import type { RouteObject } from 'react-router';

import { GuestOnly } from '@/features/auth/components/GuestOnly';
import { LoginPage } from '@/features/auth/components/LoginPage';
import { RegisterPage } from '@/features/auth/components/RegisterPage';
import { RequireAuth } from '@/features/auth/components/RequireAuth';
import { ProjectsPage } from '@/features/projects/components/ProjectsPage';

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
    children: [{ path: '/', element: <ProjectsPage /> }],
  },
  { path: '*', element: <NotFoundPage /> },
];
