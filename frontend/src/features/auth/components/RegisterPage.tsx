import { useState, type SubmitEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { errorMessage } from '@/api/ApiError';
import { Button } from '@/components/Button';
import { InlineError } from '@/components/InlineError';
import { Input } from '@/components/Input';

import { useRegister } from '../hooks/useSignIn';
import { redirectTarget } from '../lib/redirect';
import {
  hasErrors,
  validateRegistration,
  type FormErrors,
  type RegistrationValues,
} from '../lib/validation';
import { AuthLayout } from './AuthLayout';

export function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const register = useRegister();
  const [values, setValues] = useState<RegistrationValues>({
    login: '',
    password: '',
    repeatPassword: '',
  });
  const [errors, setErrors] = useState<FormErrors<RegistrationValues>>({});

  const update = (field: keyof RegistrationValues, value: string) => {
    setValues({ ...values, [field]: value });
  };

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const nextErrors = validateRegistration(values);
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) return;
    register.mutate(
      { login: values.login, password: values.password, repeat_password: values.repeatPassword },
      {
        onSuccess: () => {
          void navigate(redirectTarget(location.state), { replace: true });
        },
      },
    );
  };

  return (
    <AuthLayout
      title="Create an account"
      footer={
        <>
          Already registered?{' '}
          <Link
            to="/login"
            state={location.state as unknown}
            className="text-accent hover:underline"
          >
            Sign in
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
          hint="3–64 characters: letters, digits, “.”, “_” and “-”."
          value={values.login}
          error={errors.login}
          onChange={(event) => {
            update('login', event.target.value);
          }}
        />
        <Input
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          hint="8–128 characters."
          value={values.password}
          error={errors.password}
          onChange={(event) => {
            update('password', event.target.value);
          }}
        />
        <Input
          label="Repeat password"
          name="repeatPassword"
          type="password"
          autoComplete="new-password"
          value={values.repeatPassword}
          error={errors.repeatPassword}
          onChange={(event) => {
            update('repeatPassword', event.target.value);
          }}
        />
        <InlineError message={register.isError ? errorMessage(register.error) : null} />
        <Button type="submit" variant="primary" loading={register.isPending}>
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}
