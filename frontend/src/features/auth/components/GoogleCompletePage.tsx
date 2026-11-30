import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { errorMessage } from '@/api/ApiError';
import { http } from '@/api/client';
import type { GoogleSignInResponse } from '@/api/types';
import { buttonStyles } from '@/components/buttonStyles';
import { Spinner } from '@/components/Spinner';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

import { useAuth } from '../hooks/useAuth';
import { appPath } from '../lib/redirect';
import { AuthLayout } from './AuthLayout';

/**
 * Google sent the browser back with a one-time code. It is traded for the access token here (once,
 * even though React runs effects twice in development), then the user continues where they wanted.
 */
export function GoogleCompletePage() {
  useDocumentTitle('Signing in');
  const code = useSearchParams()[0].get('code') ?? '';
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const exchange = useQuery({
    queryKey: ['auth', 'google', code],
    queryFn: () =>
      http.json<GoogleSignInResponse>('/auth/google/exchange', {
        method: 'POST',
        body: { code },
        auth: false,
      }),
    enabled: code !== '',
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });

  useEffect(() => {
    if (!exchange.data) return;
    signIn(exchange.data.access_token, exchange.data.login);
    // Replace the history entry: going back must not land on the used code.
    void navigate(appPath(exchange.data.redirect), { replace: true });
  }, [exchange.data, signIn, navigate]);

  if (!code || exchange.isError) {
    return (
      <AuthLayout
        title="Signing in did not finish"
        focusTitle
        description={
          exchange.isError
            ? errorMessage(exchange.error)
            : 'The link is incomplete. Start again with “Continue with Google”.'
        }
      >
        <Link to="/login" replace className={buttonStyles('primary')}>
          Back to sign in
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Signing in">
      <p role="status" className="flex items-center gap-2 text-text-muted">
        <Spinner />
        Finishing the sign-in with Google…
      </p>
    </AuthLayout>
  );
}
