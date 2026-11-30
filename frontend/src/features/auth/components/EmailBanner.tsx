import { Mail } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/Button';

import { useMe } from '../hooks/useAccount';
import { ChangeEmailDialog } from './ChangeEmailDialog';
import { ResendVerificationButton } from './ResendVerificationButton';

/** Shown on every signed-in page until the account has a verified email address. */
export function EmailBanner() {
  const me = useMe();
  const [dialogOpen, setDialogOpen] = useState(false);
  if (!me.data || me.data.email_verified) return null;
  const { email } = me.data;

  return (
    <div
      role="region"
      aria-label="Email address"
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-accent/30 bg-accent-soft px-4 py-1.5 text-sm text-text"
    >
      <Mail aria-hidden className="size-4 shrink-0 text-accent" />
      <p className="min-w-0 flex-1">
        {email ? (
          <>
            Verify your email address: we sent a link to{' '}
            <span className="font-medium">{email}</span>. Until then you cannot add members.
          </>
        ) : (
          'Add an email address, so you can reset your password and add members to projects.'
        )}
      </p>
      <div className="flex items-center gap-1">
        {email && <ResendVerificationButton variant="ghost" />}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setDialogOpen(true);
          }}
        >
          {email ? 'Change address' : 'Add email address'}
        </Button>
      </div>
      <ChangeEmailDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        hasEmail={email !== null}
        hasPassword={me.data.has_password}
      />
    </div>
  );
}
