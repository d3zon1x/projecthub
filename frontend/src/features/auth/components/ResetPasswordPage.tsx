import { useRef, useState, type SubmitEvent } from 'react';
import { Link, useSearchParams } from 'react-router';

import { isApiError } from '@/api/ApiError';
import { Button } from '@/components/Button';
import { buttonStyles } from '@/components/buttonStyles';
import { InlineError } from '@/components/InlineError';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

import { useResetPassword } from '../hooks/useAccount';
import { useAuth } from '../hooks/useAuth';
import { useFocusFirstError } from '../hooks/useFocusFirstError';
import {
  hasErrors,
  serverErrors,
  validateNewPasswords,
  type FormErrors,
  type NewPasswordValues,
} from '../lib/validation';
import { AuthLayout } from './AuthLayout';
import { PasswordChecklist } from './PasswordChecklist';
import { PasswordInput } from './PasswordInput';

const FIELD_NAMES = {
  password: 'password',
  repeat_password: 'repeatPassword',
} as const satisfies Record<string, keyof NewPasswordValues>;

function ExpiredLink() {
  return (
    <AuthLayout
      title="This link has expired"
      description="A reset link works once and for one hour. Ask for a new one."
      focusTitle
    >
      <Link to="/forgot-password" className={buttonStyles('primary')}>
        Send a new link
      </Link>
    </AuthLayout>
  );
}

/**
 * Choose a new password with the token from the emailed link. The token is used only when the form
 * is sent, so mail scanners that open links do not use it up.
 */
export function ResetPasswordPage() {
  useDocumentTitle('Choose a new password');
  const token = useSearchParams()[0].get('token') ?? '';
  const { user, signOut } = useAuth();
  const reset = useResetPassword();
  const form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<NewPasswordValues>({ password: '', repeatPassword: '' });
  const [errors, setErrors] = useState<FormErrors<NewPasswordValues>>({});
  const [message, setMessage] = useState<string | null>(null);
  /** Kept here: signing out below clears the query client, the mutation's state included. */
  const [changed, setChanged] = useState(false);
  useFocusFirstError(form, errors);

  if (!token || (isApiError(reset.error) && reset.error.status === 400)) return <ExpiredLink />;

  if (changed) {
    return (
      <AuthLayout
        title="Password changed"
        description="You were signed out everywhere. Sign in with your new password."
        focusTitle
      >
        <Link to="/login" className={buttonStyles('primary')}>
          Sign in
        </Link>
      </AuthLayout>
    );
  }

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const nextErrors = validateNewPasswords(values);
    setErrors(nextErrors);
    setMessage(null);
    if (hasErrors(nextErrors)) return;
    reset.mutate(
      { token, password: values.password, repeat_password: values.repeatPassword },
      {
        onSuccess: () => {
          setChanged(true);
          // Every session ended with the reset, this tab's too.
          if (user) signOut();
        },
        onError: (error) => {
          const server = serverErrors<NewPasswordValues>(error, FIELD_NAMES);
          setErrors(server.fields);
          setMessage(server.message);
        },
      },
    );
  };

  return (
    <AuthLayout title="Choose a new password">
      <form ref={form} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <PasswordInput
          label="New password"
          name="password"
          autoComplete="new-password"
          autoFocus
          value={values.password}
          error={errors.password}
          onChange={(event) => {
            setValues({ ...values, password: event.target.value });
          }}
        />
        <PasswordInput
          label="Repeat new password"
          name="repeatPassword"
          autoComplete="new-password"
          value={values.repeatPassword}
          error={errors.repeatPassword}
          onChange={(event) => {
            setValues({ ...values, repeatPassword: event.target.value });
          }}
        />
        <PasswordChecklist password={values.password} repeatPassword={values.repeatPassword} />
        <InlineError message={message} />
        <Button type="submit" variant="primary" loading={reset.isPending}>
          Change password
        </Button>
      </form>
    </AuthLayout>
  );
}
