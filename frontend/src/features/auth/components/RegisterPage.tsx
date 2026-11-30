import { useRef, useState, type SubmitEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';

import { Button } from '@/components/Button';
import { InlineError } from '@/components/InlineError';
import { Input } from '@/components/Input';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

import type { TokenResponse } from '@/api/types';

import { useInvitationPreview } from '@/features/invitations/hooks/useInvitation';

import { useAuth } from '../hooks/useAuth';
import { useFocusFirstError } from '../hooks/useFocusFirstError';
import { useRegister } from '../hooks/useSignIn';
import {
  EMAIL_MAX,
  hasErrors,
  LOGIN_MAX,
  serverErrors,
  validateRegistration,
  type FormErrors,
  type RegistrationValues,
} from '../lib/validation';
import { redirectTarget } from '../lib/redirect';
import { AuthLayout } from './AuthLayout';
import { GoogleButton } from './GoogleButton';
import { PasswordChecklist } from './PasswordChecklist';
import { PasswordInput } from './PasswordInput';

const FIELD_NAMES = {
  login: 'login',
  email: 'email',
  password: 'password',
  repeat_password: 'repeatPassword',
} as const satisfies Record<string, keyof RegistrationValues>;

/** After signing up: the verification link is on its way; the user goes on when ready. */
function CheckEmail({ email, token }: { email: string; token: TokenResponse }) {
  const { signIn } = useAuth();
  return (
    <AuthLayout
      title="Check your email"
      focusTitle
      description={
        <>
          We sent a link to <span className="text-text">{email}</span>. Open it to confirm your
          address; it works for 24 hours. You can start working in the meantime.
        </>
      }
    >
      <Button
        variant="primary"
        onClick={() => {
          signIn(token.access_token, token.login);
        }}
      >
        Continue to ProjectHub
      </Button>
    </AuthLayout>
  );
}

export function RegisterPage() {
  useDocumentTitle('Create an account');
  const location = useLocation();
  const register = useRegister();
  const { signIn } = useAuth();
  /** Signing up from an invitation: the invited address is filled in and cannot be changed here. */
  const invitationToken = useSearchParams()[0].get('invitation') ?? '';
  const invitation = useInvitationPreview(invitationToken);
  const invitedEmail = invitation.data?.email ?? null;
  const form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<RegistrationValues>({
    login: '',
    email: '',
    password: '',
    repeatPassword: '',
  });
  const [errors, setErrors] = useState<FormErrors<RegistrationValues>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [registered, setRegistered] = useState<TokenResponse | null>(null);
  useFocusFirstError(form, errors);

  if (registered) return <CheckEmail email={values.email.trim()} token={registered} />;

  const update = (field: keyof RegistrationValues, value: string) => {
    setValues({ ...values, [field]: value });
  };

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const nextErrors = validateRegistration({ ...values, email: invitedEmail ?? values.email });
    setErrors(nextErrors);
    setMessage(null);
    if (hasErrors(nextErrors)) return;
    const email = invitedEmail ?? values.email.trim();
    register.mutate(
      {
        login: values.login,
        email,
        password: values.password,
        repeat_password: values.repeatPassword,
        ...(invitedEmail ? { invitation_token: invitationToken } : {}),
      },
      {
        // An invited address is verified already, so the user goes straight back to the invitation.
        onSuccess: (token) => {
          if (invitedEmail) signIn(token.access_token, token.login);
          else setRegistered(token);
        },
        onError: (error) => {
          const server = serverErrors<RegistrationValues>(error, FIELD_NAMES);
          setErrors(server.fields);
          setMessage(server.message);
        },
      },
    );
  };

  return (
    <AuthLayout
      title="Create an account"
      description="Write and share project knowledge with your team."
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
      {!invitedEmail && <GoogleButton target={redirectTarget(location.state)} />}
      <form ref={form} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input
          label="Login"
          name="login"
          autoComplete="username"
          autoFocus
          maxLength={LOGIN_MAX}
          hint="3–64 characters: letters, digits, “.”, “_” and “-”."
          value={values.login}
          error={errors.login}
          onChange={(event) => {
            update('login', event.target.value);
          }}
        />
        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={EMAIL_MAX}
          hint={invitedEmail ? 'The address you were invited at.' : 'We send a link to confirm it.'}
          readOnly={invitedEmail !== null}
          value={invitedEmail ?? values.email}
          error={errors.email}
          onChange={(event) => {
            update('email', event.target.value);
          }}
        />
        <PasswordInput
          label="Password"
          name="password"
          autoComplete="new-password"
          value={values.password}
          error={errors.password}
          onChange={(event) => {
            update('password', event.target.value);
          }}
        />
        <PasswordInput
          label="Repeat password"
          name="repeatPassword"
          autoComplete="new-password"
          value={values.repeatPassword}
          error={errors.repeatPassword}
          onChange={(event) => {
            update('repeatPassword', event.target.value);
          }}
        />
        <PasswordChecklist password={values.password} repeatPassword={values.repeatPassword} />
        <InlineError message={message} />
        <Button type="submit" variant="primary" loading={register.isPending}>
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}
