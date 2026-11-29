import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { errorMessage, isApiError } from '@/api/ApiError';
import { queryKeys } from '@/api/queryKeys';
import type { PageVersionSummary } from '@/api/types';
import { Button } from '@/components/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ErrorState } from '@/components/ErrorState';
import { Modal } from '@/components/Modal';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/toastStore';
import { MarkdownPreview } from '@/features/editor/components/MarkdownPreview';
import { formatDateTime } from '@/lib/time';

import { useRestoreVersion, useVersion } from '../hooks/useVersions';

interface VersionDialogProps {
  pageId: number;
  summary: PageVersionSummary;
  /** Revision the editor shows; restoring is based on it. */
  currentRevision: number;
  /** Restoring is blocked while the editor has changes the server does not have yet. */
  canRestore: boolean;
  onClose: () => void;
}

/** A read-only preview of one version, with Restore. */
export function VersionDialog({
  pageId,
  summary,
  currentRevision,
  canRestore,
  onClose,
}: VersionDialogProps) {
  const queryClient = useQueryClient();
  const version = useVersion(pageId, summary.id);
  const restore = useRestoreVersion(pageId);
  const [confirming, setConfirming] = useState(false);

  const handleRestore = () => {
    restore.mutate(
      { versionId: summary.id, revision: currentRevision },
      {
        onSuccess: (page) => {
          toast.success(`Revision ${summary.revision} restored as revision ${page.revision}`);
          setConfirming(false);
          onClose();
        },
        onError: (error) => {
          setConfirming(false);
          if (isApiError(error) && error.status === 409) {
            toast.error('The page changed in the meantime. Check the latest text and try again.');
            void queryClient.invalidateQueries({ queryKey: queryKeys.page(pageId) });
          } else {
            toast.error(errorMessage(error));
          }
        },
      },
    );
  };

  return (
    <>
      <Modal
        open
        size="lg"
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title={`Revision ${summary.revision}`}
        description={`${summary.author_login ?? 'Deleted user'} · ${formatDateTime(summary.created_at)}`}
        footer={
          <>
            {!canRestore && (
              <p className="mr-auto self-center text-sm text-text-faint">
                Wait until your changes are saved to restore.
              </p>
            )}
            <Button onClick={onClose}>Close</Button>
            <Button
              variant="primary"
              disabled={!canRestore || !version.isSuccess}
              onClick={() => {
                setConfirming(true);
              }}
            >
              Restore this version
            </Button>
          </>
        }
      >
        {version.isPending && (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-7 w-60" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        )}
        {version.isError && (
          <ErrorState
            message={errorMessage(version.error)}
            onRetry={() => void version.refetch()}
          />
        )}
        {version.isSuccess && (
          <article aria-label={`Revision ${summary.revision} content`}>
            <h1 className="mb-4 text-h2 font-semibold text-text-strong">{version.data.title}</h1>
            <MarkdownPreview content={version.data.content_md} />
          </article>
        )}
      </Modal>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        tone="default"
        title={`Restore revision ${summary.revision}?`}
        message="The current text is saved as a version first, then replaced with this one. Nothing is lost."
        confirmLabel="Restore"
        pending={restore.isPending}
        onConfirm={handleRestore}
      />
    </>
  );
}
