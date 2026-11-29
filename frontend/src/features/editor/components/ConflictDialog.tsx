import { Copy } from 'lucide-react';

import { Button } from '@/components/Button';
import { Modal } from '@/components/Modal';

interface ConflictDialogProps {
  open: boolean;
  reloading: boolean;
  onCopy: () => void;
  onReload: () => void;
  onOverwrite: () => void;
}

export function ConflictDialog({
  open,
  reloading,
  onCopy,
  onReload,
  onOverwrite,
}: ConflictDialogProps) {
  return (
    <Modal
      open={open}
      onOpenChange={() => undefined}
      dismissible={false}
      title="This page was changed by someone else"
      description="Your latest edits were not saved, because they are based on an older revision."
      footer={
        <>
          <Button variant="ghost" onClick={onCopy} className="mr-auto">
            <Copy aria-hidden className="size-3.5" />
            Copy my text
          </Button>
          <Button onClick={onReload} loading={reloading}>
            Reload latest
          </Button>
          <Button variant="danger" onClick={onOverwrite}>
            Overwrite with mine
          </Button>
        </>
      }
    >
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-base text-text-muted">
        <li>
          <strong className="font-medium text-text">Reload latest</strong> shows the other
          person&apos;s version and discards your unsaved edits.
        </li>
        <li>
          <strong className="font-medium text-text">Overwrite with mine</strong> saves your version
          on top. When another member wrote the other version, it is kept in the version history.
        </li>
        <li>Copy your text first if you want to merge the two by hand.</li>
      </ul>
    </Modal>
  );
}
