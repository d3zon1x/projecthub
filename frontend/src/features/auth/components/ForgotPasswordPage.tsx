import { useRef, useState, type SubmitEvent } from 'react';
import { Link, useNavigate } from 'react-router';

import { Button } from '@/components/Button';
import { InlineError } from '@/components/InlineError';
import { Input } from '@/components/Input';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

import { useForgotPassword } from '../hooks/useAccount';
import { useFocusFirstError } from '../hooks/useFocusFirstError';
import { checkEmailState } from '../lib/checkEmail';
import { EMAIL_MAX, serverErrors, validateEmail } from '../lib/validation';
import { AuthLayout } from './AuthLayout';

interface ForgotValues {
  email: string;
}

export function ForgotPasswordPage() {
  useDocumentTitle('Forgot password');
  const navigate = useNavigate();
  const forgot = useForgotPassword();
  const form = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<{ email?: string }>({});
  const [message, setMessage] = useState<string | null>(null);
  useFocusFirstError(form, errors);

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const error = validateEmail(email);
    setErrors(error ? { email: error } : {});
    setMessage(null);
    if (error) return;
    forgot.mutate(email.trim(), {
      onSuccess: () => {
        void navigate('/check-email', { state: checkEmailState(email) });
      },
      onError: (failure) => {
        const server = serverErrors<ForgotValues>(failure, { email: 'email' });
        setErrors(server.fields);
        setMessage(server.message);
      },
    });
  };

  return (
    <AuthLayout
      title="Forgot your password?"
      description="Enter the email address of your account and we will send you a link to choose a new password."
      footer={
        <Link to="/login" className="text-accent hover:underline">
          Back to sign in
        </Link>
      }
    >
      <form ref={form} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          autoFocus
          maxLength={EMAIL_MAX}
          value={email}
          error={errors.email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
        />
        <InlineError message={message} />
        <Button type="submit" variant="primary" loading={forgot.isPending}>
          Send reset link
        </Button>
      </form>
    </AuthLayout>
  );
}
