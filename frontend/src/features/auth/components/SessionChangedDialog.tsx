import { Button } from '@/components/Button';
import { Modal } from '@/components/Modal';

export type SessionChange = 'other-user' | 'signed-out';

const TEXT: Record<SessionChange, { title: string; action: string }> = {
  'other-user': { title: 'Signed in as another account in a different tab', action: 'Reload' },
  'signed-out': { title: 'Signed out in a different tab', action: 'Sign in again' },
};

/**
 * Shown when another tab changed who is signed in. This tab stops working with the old account;
 * unsaved page text stays in this device's draft backup for the account that wrote it.
 */
export function SessionChangedDialog({ change }: { change: SessionChange }) {
  const { title, action } = TEXT[change];
  return (
    <Modal
      open
      onOpenChange={() => undefined}
      dismissible={false}
      size="sm"
      title={title}
      footer={
        <Button
          variant="primary"
          onClick={() => {
            window.location.reload();
          }}
        >
          {action}
        </Button>
      }
    >
      <p className="text-base text-text-muted">
        This tab no longer sends changes, so nothing is saved under the wrong account. Unsaved page
        text is kept on this device and offered again when you open the page with the same account.
      </p>
    </Modal>
  );
}
