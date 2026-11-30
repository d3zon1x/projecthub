import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';

import { errorMessage, isApiError } from '@/api/ApiError';
import type { InvitationPreview } from '@/api/types';
import { Button } from '@/components/Button';
import { buttonStyles } from '@/components/buttonStyles';
import { ErrorState } from '@/components/ErrorState';
import { InlineError } from '@/components/InlineError';
import { Spinner } from '@/components/Spinner';
import { AuthLayout } from '@/features/auth/components/AuthLayout';
import { useMe } from '@/features/auth/hooks/useAccount';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { projectPath } from '@/lib/paths';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

import { useAcceptInvitation, useInvitationPreview } from '../hooks/useInvitation';

function describe(preview: InvitationPreview) {
  return (
    <>
      {preview.invited_by ?? 'A project owner'} invited{' '}
      <span className="text-text">{preview.email}</span> to work on this project.
    </>
  );
}

/** Signed in: accept as this account, or switch accounts when the invitation is for another address. */
function SignedInChoice({ token, preview }: { token: string; preview: InvitationPreview }) {
  const me = useMe();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const accept = useAcceptInvitation(token);

  if (me.isPending) return <Spinner label="Loading your account" />;
  if (me.isError) return <InlineError message={errorMessage(me.error)} />;

  if (me.data.email !== preview.email) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-base text-text-muted">
          You are signed in as <span className="text-text">{me.data.login}</span>
          {me.data.email ? ` (${me.data.email})` : ''}. Sign in with the account for{' '}
          <span className="text-text">{preview.email}</span>, or create one, to accept.
        </p>
        <div>
          {/* Signed out, this page offers to sign in or to create the invited account. */}
          <Button variant="primary" onClick={signOut}>
            Sign out and continue
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <InlineError message={accept.isError ? errorMessage(accept.error) : null} />
      <div>
        <Button
          variant="primary"
          loading={accept.isPending}
          onClick={() => {
            accept.mutate(undefined, {
              onSuccess: (accepted) => {
                void navigate(projectPath(accepted.project_id));
              },
            });
          }}
        >
          Accept and open the project
        </Button>
      </div>
    </div>
  );
}

/** Opened from the invitation email; works signed in or out. */
export function InvitationPage() {
  useDocumentTitle('Invitation');
  const token = useSearchParams()[0].get('token') ?? '';
  const location = useLocation();
  const { user } = useAuth();
  const preview = useInvitationPreview(token);

  if (!token || (isApiError(preview.error) && preview.error.status === 404)) {
    return (
      <AuthLayout
        title="This invitation is no longer valid"
        focusTitle
        description="It may have expired, been revoked or already been used. Ask the project owner to invite you again."
      >
        <Link to="/" className={buttonStyles('secondary')}>
          Go to ProjectHub
        </Link>
      </AuthLayout>
    );
  }

  if (preview.isError) {
    return (
      <AuthLayout title="Invitation">
        <ErrorState message={errorMessage(preview.error)} onRetry={() => void preview.refetch()} />
      </AuthLayout>
    );
  }

  if (preview.isPending) {
    return (
      <AuthLayout title="Invitation">
        <Spinner label="Loading the invitation" />
      </AuthLayout>
    );
  }

  const back = { from: location };
  return (
    <AuthLayout
      title={`Join “${preview.data.project_name}”`}
      focusTitle
      description={describe(preview.data)}
    >
      {user ? (
        <SignedInChoice token={token} preview={preview.data} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Link
            to={`/register?invitation=${encodeURIComponent(token)}`}
            state={back}
            className={buttonStyles('primary')}
          >
            Create an account
          </Link>
          <Link to="/login" state={back} className={buttonStyles('secondary')}>
            Sign in
          </Link>
        </div>
      )}
    </AuthLayout>
  );
}
