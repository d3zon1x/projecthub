import { Link, useSearchParams } from 'react-router';

import { errorMessage, isApiError } from '@/api/ApiError';
import { buttonStyles } from '@/components/buttonStyles';
import { ErrorState } from '@/components/ErrorState';
import { Spinner } from '@/components/Spinner';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

import { useEmailVerification } from '../hooks/useAccount';
import { useAuth } from '../hooks/useAuth';
import { AuthLayout } from './AuthLayout';
import { ResendVerificationButton } from './ResendVerificationButton';

/** Opened from the emailed link: confirms the address, signed in or not. */
export function VerifyEmailPage() {
  useDocumentTitle('Verify email address');
  const token = useSearchParams()[0].get('token') ?? '';
  const { user } = useAuth();
  const verification = useEmailVerification(token);

  if (verification.isSuccess) {
    return (
      <AuthLayout
        title="Email verified"
        focusTitle
        description={
          <>
            <span className="text-text">{verification.data.email}</span> is confirmed.
          </>
        }
      >
        <Link to="/" className={buttonStyles('primary')}>
          Continue to ProjectHub
        </Link>
      </AuthLayout>
    );
  }

  const expired = !token || (isApiError(verification.error) && verification.error.status === 400);
  if (expired) {
    return (
      <AuthLayout
        title="This link has expired"
        focusTitle
        description="A verification link works once and for 24 hours, and only the newest one works."
      >
        {user ? (
          <ResendVerificationButton />
        ) : (
          <Link to="/login" className={buttonStyles('primary')}>
            Sign in to get a new link
          </Link>
        )}
      </AuthLayout>
    );
  }

  if (verification.isError) {
    return (
      <AuthLayout title="Verify email address">
        <ErrorState
          message={errorMessage(verification.error)}
          onRetry={() => void verification.refetch()}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Verify email address">
      <p role="status" className="flex items-center gap-2 text-text-muted">
        <Spinner />
        Confirming your address…
      </p>
    </AuthLayout>
  );
}
