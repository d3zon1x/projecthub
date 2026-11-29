import { useState, type SubmitEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { errorMessage } from '@/api/ApiError';
import { Button } from '@/components/Button';
import { InlineError } from '@/components/InlineError';
import { Input } from '@/components/Input';

import { useSignIn } from '../hooks/useSignIn';
import { redirectTarget } from '../lib/redirect';
import { hasErrors, validateSignIn, type FormErrors, type SignInValues } from '../lib/validation';
import { AuthLayout } from './AuthLayout';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const signIn = useSignIn();
  const [values, setValues] = useState<SignInValues>({ login: '', password: '' });
  const [errors, setErrors] = useState<FormErrors<SignInValues>>({});

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const nextErrors = validateSignIn(values);
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) return;
    signIn.mutate(values, {
      onSuccess: () => {
        void navigate(redirectTarget(location.state), { replace: true });
      },
    });
  };

  return (
    <AuthLayout
      title="Sign in"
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
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input
          label="Login"
          name="login"
          autoComplete="username"
          autoFocus
          value={values.login}
          error={errors.login}
          onChange={(event) => {
            setValues({ ...values, login: event.target.value });
          }}
        />
        <Input
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={values.password}
          error={errors.password}
          onChange={(event) => {
            setValues({ ...values, password: event.target.value });
          }}
        />
        <InlineError message={signIn.isError ? errorMessage(signIn.error) : null} />
        <Button type="submit" variant="primary" loading={signIn.isPending}>
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
}
