import { Button } from '@/components/Button';
import { Modal } from '@/components/Modal';
import { formatDateTime } from '@/lib/time';

import type { DraftBackupRecord } from '../lib/draftBackup';

interface RestoreDraftDialogProps {
  draft: DraftBackupRecord;
  serverRevision: number;
  onRestore: () => void;
  onDiscard: () => void;
}

/** Offered when this device has a draft of the page that never reached the server. */
export function RestoreDraftDialog({
  draft,
  serverRevision,
  onRestore,
  onDiscard,
}: RestoreDraftDialogProps) {
  const changedSince = serverRevision > draft.baseRevision;
  return (
    <Modal
      open
      onOpenChange={() => undefined}
      dismissible={false}
      size="sm"
      title="Restore unsaved draft?"
      description={`This device kept changes from ${formatDateTime(new Date(draft.savedAt).toISOString())} that were never saved.`}
      footer={
        <>
          <Button onClick={onDiscard}>Discard</Button>
          <Button variant="primary" onClick={onRestore}>
            Restore draft
          </Button>
        </>
      }
    >
      <p className="text-base text-text-muted">
        {changedSince
          ? `The page has changed since (revision ${draft.baseRevision} → ${serverRevision}). After restoring you can compare and choose which version to keep.`
          : 'Restoring puts your draft back into the editor and saves it.'}
      </p>
    </Modal>
  );
}
