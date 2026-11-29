import { useEffect, useState, type SubmitEvent } from 'react';

import { errorMessage } from '@/api/ApiError';
import { isWaitingForSignIn, onSessionExpired, resumeSession } from '@/api/session';
import { Button } from '@/components/Button';
import { InlineError } from '@/components/InlineError';
import { Input } from '@/components/Input';
import { Modal } from '@/components/Modal';

import { useAuth, useCurrentLogin } from '../hooks/useAuth';
import { useSignIn } from '../hooks/useSignIn';

/**
 * Asks for the password again when the token expires. The current screen stays mounted underneath,
 * so nothing typed is lost, and the requests that failed are retried after signing in.
 */
export function SessionExpiredDialog() {
  const login = useCurrentLogin();
  const { signOut } = useAuth();
  const signIn = useSignIn();
  const [open, setOpen] = useState(isWaitingForSignIn);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string>();

  useEffect(
    () =>
      onSessionExpired(() => {
        setOpen(true);
      }),
    [],
  );

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!password) {
      setPasswordError('Enter your password.');
      return;
    }
    setPasswordError(undefined);
    signIn.mutate(
      { login, password },
      {
        onSuccess: () => {
          setPassword('');
          setOpen(false);
          resumeSession();
        },
      },
    );
  };

  return (
    <Modal
      open={open}
      onOpenChange={setOpen}
      dismissible={false}
      size="sm"
      title="Session expired, sign in again"
      description="Your changes are kept. They are sent as soon as you sign in."
    >
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input label="Login" name="login" autoComplete="username" value={login} readOnly />
        <Input
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={password}
          error={passwordError}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
        />
        <InlineError message={signIn.isError ? errorMessage(signIn.error) : null} />
        <div className="flex justify-end gap-2">
          <Button onClick={signOut}>Sign out</Button>
          <Button type="submit" variant="primary" loading={signIn.isPending}>
            Sign in
          </Button>
        </div>
      </form>
    </Modal>
  );
}
