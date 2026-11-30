import { useRef, useState, type SubmitEvent } from 'react';

import { Button } from '@/components/Button';
import { InlineError } from '@/components/InlineError';
import { Input } from '@/components/Input';
import { Modal } from '@/components/Modal';
import { toast } from '@/components/toastStore';

import { useChangeEmail } from '../hooks/useAccount';
import { useFocusFirstError } from '../hooks/useFocusFirstError';
import { EMAIL_MAX, serverErrors, validateEmail, type FormErrors } from '../lib/validation';
import { PasswordInput } from './PasswordInput';

interface EmailValues {
  email: string;
  password: string;
}

interface ChangeEmailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Accounts from before emails were required add their first address here. */
  hasEmail: boolean;
  /** Accounts created with Google have no password; their sign-in already proved who they are. */
  hasPassword: boolean;
}

export function ChangeEmailDialog({
  open,
  onOpenChange,
  hasEmail,
  hasPassword,
}: ChangeEmailDialogProps) {
  const changeEmail = useChangeEmail();
  const form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<EmailValues>({ email: '', password: '' });
  const [errors, setErrors] = useState<FormErrors<EmailValues>>({});
  const [message, setMessage] = useState<string | null>(null);
  useFocusFirstError(form, errors);

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const nextErrors: FormErrors<EmailValues> = {};
    const emailError = validateEmail(values.email);
    if (emailError) nextErrors.email = emailError;
    if (hasPassword && !values.password) nextErrors.password = 'Enter your current password.';
    setErrors(nextErrors);
    setMessage(null);
    if (emailError || (hasPassword && !values.password)) return;
    changeEmail.mutate(
      hasPassword
        ? { email: values.email.trim(), password: values.password }
        : { email: values.email.trim() },
      {
        onSuccess: (me) => {
          toast.success(`We sent a link to ${me.email ?? values.email}. Open it to confirm.`);
          setValues({ email: '', password: '' });
          onOpenChange(false);
        },
        onError: (error) => {
          const server = serverErrors<EmailValues>(error, { email: 'email', password: 'password' });
          if (server.message === 'The password is not correct') {
            setErrors({ password: server.message });
            return;
          }
          setErrors(server.fields);
          setMessage(server.message);
        },
      },
    );
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={hasEmail ? 'Change email address' : 'Add an email address'}
      description="We send a link to the new address; it counts once you open it."
    >
      <form ref={form} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={EMAIL_MAX}
          value={values.email}
          error={errors.email}
          onChange={(event) => {
            setValues({ ...values, email: event.target.value });
          }}
        />
        {hasPassword && (
          <PasswordInput
            label="Current password"
            name="password"
            autoComplete="current-password"
            value={values.password}
            error={errors.password}
            onChange={(event) => {
              setValues({ ...values, password: event.target.value });
            }}
          />
        )}
        <InlineError message={message} />
        <div className="flex justify-end gap-2">
          <Button
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={changeEmail.isPending}>
            Send link
          </Button>
        </div>
      </form>
    </Modal>
  );
}
