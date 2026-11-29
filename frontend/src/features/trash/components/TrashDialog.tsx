import { RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { errorMessage } from '@/api/ApiError';
import type { TrashedPage } from '@/api/types';
import { Button } from '@/components/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { IconButton } from '@/components/IconButton';
import { Modal } from '@/components/Modal';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/toastStore';
import { formatDateTime, formatRelativeTime } from '@/lib/time';

import { useDeletePermanently, useRestorePage, useTrash } from '../hooks/useTrash';

interface TrashDialogProps {
  projectId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TrashDialog({ projectId, open, onOpenChange }: TrashDialogProps) {
  const trash = useTrash(projectId);
  const restore = useRestorePage(projectId);
  const deletePermanently = useDeletePermanently(projectId);
  const [toDelete, setToDelete] = useState<TrashedPage | null>(null);

  const handleRestore = (page: TrashedPage) => {
    restore.mutate(page.id, {
      onSuccess: (restored) => {
        const movedToRoot = page.parent_id !== null && restored.parent_id === null;
        toast.success(
          movedToRoot
            ? `“${page.title}” restored at the top level, because its parent is still in the trash`
            : `“${page.title}” restored`,
        );
      },
      onError: (error) => {
        toast.error(errorMessage(error));
      },
    });
  };

  const handleDelete = () => {
    if (!toDelete) return;
    deletePermanently.mutate(toDelete.id, {
      onSuccess: () => {
        toast.success(`“${toDelete.title}” deleted for good`);
        setToDelete(null);
      },
      onError: (error) => {
        toast.error(errorMessage(error));
        setToDelete(null);
      },
    });
  };

  return (
    <>
      <Modal
        open={open}
        onOpenChange={onOpenChange}
        title="Trash"
        description="Deleted pages with their subpages. Restore them or delete them for good."
      >
        {trash.isPending && (
          <div className="flex flex-col gap-2">
            {[0, 1, 2].map((row) => (
              <Skeleton key={row} className="h-9" />
            ))}
          </div>
        )}
        {trash.isError && (
          <ErrorState message={errorMessage(trash.error)} onRetry={() => void trash.refetch()} />
        )}
        {trash.isSuccess && trash.data.length === 0 && (
          <EmptyState icon={Trash2} title="The trash is empty" />
        )}
        {trash.isSuccess && trash.data.length > 0 && (
          <ul aria-label="Pages in the trash" className="flex flex-col">
            {trash.data.map((page) => (
              <li
                key={page.id}
                className="flex h-11 items-center gap-2 border-b border-border last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-text">{page.title || 'Untitled'}</p>
                  <p className="text-sm text-text-faint" title={formatDateTime(page.deleted_at)}>
                    Deleted {formatRelativeTime(page.deleted_at)}
                  </p>
                </div>
                <Button
                  size="sm"
                  loading={restore.isPending && restore.variables === page.id}
                  onClick={() => {
                    handleRestore(page);
                  }}
                >
                  <RotateCcw aria-hidden className="size-3.5" />
                  Restore
                </Button>
                <IconButton
                  icon={Trash2}
                  label={`Delete ${page.title || 'Untitled'} for good`}
                  size="sm"
                  className="hover:text-danger"
                  onClick={() => {
                    setToDelete(page);
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </Modal>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setToDelete(null);
        }}
        title="Delete for good?"
        message={`“${toDelete?.title ?? ''}”, its subpages, versions and attachments will be deleted. This cannot be undone.`}
        confirmLabel="Delete for good"
        pending={deletePermanently.isPending}
        onConfirm={handleDelete}
      />
    </>
  );
}
