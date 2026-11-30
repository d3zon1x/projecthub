import { Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router';

import { errorMessage } from '@/api/ApiError';
import { Button } from '@/components/Button';
import { Modal } from '@/components/Modal';
import { Spinner } from '@/components/Spinner';

import type { AutosaveController } from '../lib/autosave';

interface UnsavedChangesGuardProps {
  controller: AutosaveController;
  /** False when leaving must not be held up (access to the page is lost). */
  enabled: boolean;
  onCopy: () => void;
}

/**
 * Holds in-app navigation while the page has changes the server does not have. Pending edits are
 * saved first and the navigation continues by itself; only when saving fails, is offline or ends in
 * a conflict does the user choose between staying and discarding.
 */
export function UnsavedChangesGuard({ controller, enabled, onCopy }: UnsavedChangesGuardProps) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      enabled &&
      currentLocation.pathname !== nextLocation.pathname &&
      controller.hasUnsavedChanges(),
  );
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    let active = true;
    controller.whenSaved().then(
      () => {
        if (active) blocker.proceed();
      },
      (error: unknown) => {
        if (!active) return;
        // Lost access has its own dialog (with Copy text and a way out); stay on the page for it.
        if (controller.getState().status === 'lost') blocker.reset();
        else setFailure(errorMessage(error, 'Your latest changes could not be saved.'));
      },
    );
    return () => {
      active = false;
    };
  }, [blocker, controller]);

  const stay = () => {
    setFailure(null);
    blocker.reset?.();
  };

  const discard = () => {
    setFailure(null);
    controller.discard();
    blocker.proceed?.();
  };

  return (
    <Modal
      open={blocker.state === 'blocked'}
      onOpenChange={() => undefined}
      dismissible={false}
      size="sm"
      title="Leave this page?"
      description={
        failure === null
          ? 'Saving your latest changes…'
          : 'Your latest changes are not saved. Copy them, or stay and try again.'
      }
      footer={
        failure === null ? undefined : (
          <>
            <Button variant="ghost" onClick={onCopy} className="mr-auto">
              <Copy aria-hidden className="size-3.5" />
              Copy text
            </Button>
            <Button variant="danger" onClick={discard}>
              Discard changes
            </Button>
            <Button variant="primary" onClick={stay}>
              Stay
            </Button>
          </>
        )
      }
    >
      {failure === null ? (
        <Spinner label="Saving" />
      ) : (
        <p className="text-base text-text-muted">{failure}</p>
      )}
    </Modal>
  );
}
