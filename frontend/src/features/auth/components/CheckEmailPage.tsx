import { Link, Navigate, useLocation } from 'react-router';

import { useDocumentTitle } from '@/lib/useDocumentTitle';

import { readCheckEmailState } from '../lib/checkEmail';
import { AuthLayout } from './AuthLayout';

/** Shown after asking for a password reset link; it does not say whether the account exists. */
export function CheckEmailPage() {
  useDocumentTitle('Check your email');
  const email = readCheckEmailState(useLocation().state);
  if (email === null) return <Navigate to="/login" replace />;

  return (
    <AuthLayout
      title="Check your email"
      focusTitle
      description={
        <>
          If an account uses <span className="text-text">{email}</span>, we sent it a link to choose
          a new password. The link works for one hour.
        </>
      }
      footer={
        <Link to="/login" className="text-accent hover:underline">
          Back to sign in
        </Link>
      }
    />
  );
}
