import type { RouteObject } from 'react-router';

import { CheckEmailPage } from '@/features/auth/components/CheckEmailPage';
import { ForgotPasswordPage } from '@/features/auth/components/ForgotPasswordPage';
import { GoogleCompletePage } from '@/features/auth/components/GoogleCompletePage';
import { GuestOnly } from '@/features/auth/components/GuestOnly';
import { LoginPage } from '@/features/auth/components/LoginPage';
import { RegisterPage } from '@/features/auth/components/RegisterPage';
import { RequireAuth } from '@/features/auth/components/RequireAuth';
import { ResetPasswordPage } from '@/features/auth/components/ResetPasswordPage';
import { VerifyEmailPage } from '@/features/auth/components/VerifyEmailPage';
import { InvitationPage } from '@/features/invitations/components/InvitationPage';
import { PageScreen } from '@/features/pages/components/PageScreen';
import { ProjectHome } from '@/features/projects/components/ProjectHome';
import { ProjectsPage } from '@/features/projects/components/ProjectsPage';

import { WorkspaceLayout } from './layouts/WorkspaceLayout';
import { NotFoundPage } from './routes/NotFoundPage';
import { RouteErrorPage } from './routes/RouteErrorPage';

export const routes: RouteObject[] = [
  {
    errorElement: <RouteErrorPage />,
    children: [
      {
        element: <GuestOnly />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
          { path: '/forgot-password', element: <ForgotPasswordPage /> },
        ],
      },
      // Opened from emailed links, so they work whether or not someone is signed in on this device.
      { path: '/verify-email', element: <VerifyEmailPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { path: '/check-email', element: <CheckEmailPage /> },
      { path: '/invite', element: <InvitationPage /> },
      { path: '/auth/google/complete', element: <GoogleCompletePage /> },
      {
        element: <RequireAuth />,
        children: [
          { path: '/', element: <ProjectsPage /> },
          {
            path: '/projects/:projectId',
            element: <WorkspaceLayout />,
            children: [
              { index: true, element: <ProjectHome /> },
              { path: 'pages/:pageId', element: <PageScreen /> },
            ],
          },
        ],
      },
      {
        // Shared pages are public: they render outside the sign-in checks, loaded on demand.
        path: '/s/:token/:pageId?',
        lazy: () =>
          import('@/features/shares/components/SharedPageScreen').then((module) => ({
            Component: module.SharedPageScreen,
          })),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
