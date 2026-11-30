import { useRef, useState, type SubmitEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';

import { errorMessage } from '@/api/ApiError';
import { Button } from '@/components/Button';
import { InlineError } from '@/components/InlineError';
import { Input } from '@/components/Input';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

import { useFocusFirstError } from '../hooks/useFocusFirstError';
import { useSignIn } from '../hooks/useSignIn';
import {
  EMAIL_MAX,
  hasErrors,
  validateSignIn,
  type FormErrors,
  type SignInValues,
} from '../lib/validation';
import { googleErrorMessage, redirectTarget } from '../lib/redirect';
import { AuthLayout } from './AuthLayout';
import { GoogleButton } from './GoogleButton';
import { PasswordInput } from './PasswordInput';

export function LoginPage() {
  useDocumentTitle('Sign in');
  const location = useLocation();
  const googleError = googleErrorMessage(useSearchParams()[0].get('google_error'));
  const signIn = useSignIn();
  const form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<SignInValues>({ login: '', password: '' });
  const [errors, setErrors] = useState<FormErrors<SignInValues>>({});
  useFocusFirstError(form, errors);

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const nextErrors = validateSignIn(values);
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) return;
    signIn.mutate({ login: values.login.trim(), password: values.password });
  };

  return (
    <AuthLayout
      title="Sign in"
      description="Welcome back to your projects."
      footer={
        <>
          No account yet?{' '}
          <Link
            to="/register"
            state={location.state as unknown}
            className="text-accent hover:underline"
          >
            Create one
          </Link>
        </>
      }
    >
      {googleError && (
        <div className="mb-5">
          <InlineError message={googleError} />
        </div>
      )}
      <GoogleButton target={redirectTarget(location.state)} />
      <form ref={form} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input
          label="Login or email"
          name="login"
          autoComplete="username"
          autoFocus
          maxLength={EMAIL_MAX}
          value={values.login}
          error={errors.login}
          onChange={(event) => {
            setValues({ ...values, login: event.target.value });
          }}
        />
        <div className="flex flex-col gap-1.5">
          <PasswordInput
            label="Password"
            name="password"
            autoComplete="current-password"
            value={values.password}
            error={errors.password}
            onChange={(event) => {
              setValues({ ...values, password: event.target.value });
            }}
          />
          <Link to="/forgot-password" className="self-end text-sm text-accent hover:underline">
            Forgot password?
          </Link>
        </div>
        <InlineError message={signIn.isError ? errorMessage(signIn.error) : null} />
        <Button type="submit" variant="primary" loading={signIn.isPending}>
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
}
