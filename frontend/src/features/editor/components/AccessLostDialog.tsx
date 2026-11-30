import { Copy, FileX } from 'lucide-react';
import { Link } from 'react-router';

import type { ApiError } from '@/api/ApiError';
import { Button } from '@/components/Button';
import { buttonStyles } from '@/components/buttonStyles';
import { EmptyState } from '@/components/EmptyState';
import { Modal } from '@/components/Modal';

interface AccessLostDialogProps {
  error: ApiError;
  onCopy: () => void;
}

function reasonFor(error: ApiError): string {
  return error.status === 404
    ? 'The page was deleted or moved to the trash.'
    : 'You were removed from the project, or the project was deleted.';
}

/** The page is gone and nothing unsaved is at stake: a plain notice instead of the editor. */
export function PageGone({ error }: { error: ApiError }) {
  return (
    <div className="px-10 py-10">
      <EmptyState
        icon={FileX}
        title="This page is not available"
        description={reasonFor(error)}
        action={
          <Link to="/" className={buttonStyles('secondary', 'sm')}>
            Go to projects
          </Link>
        }
      />
    </div>
  );
}

/** Saving is impossible for good: say why, offer the text, and a way back to the project list. */
export function AccessLostDialog({ error, onCopy }: AccessLostDialogProps) {
  const reason = reasonFor(error);
  return (
    <Modal
      open
      onOpenChange={() => undefined}
      dismissible={false}
      size="sm"
      title="You no longer have access to this page"
      description={reason}
      footer={
        <>
          <Button variant="ghost" onClick={onCopy} className="mr-auto">
            <Copy aria-hidden className="size-3.5" />
            Copy text
          </Button>
          <Link to="/" className={buttonStyles('primary')}>
            Go to projects
          </Link>
        </>
      }
    >
      <p className="text-base text-text-muted">
        Your latest changes could not be saved. Copy them before you leave; they also stay on this
        device and are offered again if you get access back.
      </p>
    </Modal>
  );
}
