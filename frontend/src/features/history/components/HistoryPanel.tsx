import { History, Save } from 'lucide-react';
import { useState } from 'react';

import { errorMessage } from '@/api/ApiError';
import type { PageVersionSummary } from '@/api/types';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/toastStore';
import { formatDateTime, formatRelativeTime } from '@/lib/time';

import { useSaveVersion, useVersions } from '../hooks/useVersions';
import { VersionDialog } from './VersionDialog';

interface HistoryPanelProps {
  pageId: number;
  revision: number;
  /** False while the editor has changes the server does not have yet. */
  isSaved: boolean;
}

export function HistoryPanel({ pageId, revision, isSaved }: HistoryPanelProps) {
  const versions = useVersions(pageId);
  const saveVersion = useSaveVersion(pageId);
  const [selected, setSelected] = useState<PageVersionSummary | null>(null);
  const items = versions.data?.pages.flat() ?? [];

  const handleSave = () => {
    saveVersion.mutate(revision, {
      onSuccess: ({ created, version }) => {
        toast.success(
          created
            ? `Revision ${version.revision} saved as a version`
            : `Revision ${version.revision} is already in the history`,
        );
      },
      onError: (error) => {
        toast.error(errorMessage(error));
      },
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Button
          variant="secondary"
          size="sm"
          disabled={!isSaved}
          loading={saveVersion.isPending}
          onClick={handleSave}
        >
          <Save aria-hidden className="size-3.5" />
          Save version of revision {revision}
        </Button>
        <p className="text-sm text-text-faint">
          {isSaved
            ? 'Versions are also saved automatically when someone else edits or time passes.'
            : 'Wait until your changes are saved.'}
        </p>
      </div>

      {versions.isPending && (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-10" />
          ))}
        </div>
      )}
      {versions.isError && (
        <ErrorState
          message={errorMessage(versions.error)}
          onRetry={() => void versions.refetch()}
        />
      )}
      {versions.isSuccess && items.length === 0 && (
        <EmptyState
          icon={History}
          title="No versions yet"
          description="Save a version to be able to come back to this text later."
        />
      )}
      {items.length > 0 && (
        <ul aria-label="Versions" className="-mx-2 flex flex-col">
          {items.map((version) => (
            <li key={version.id}>
              <button
                type="button"
                onClick={() => {
                  setSelected(version);
                }}
                className="flex w-full items-center gap-3 rounded-sm px-2 py-2 text-left hover:bg-hover"
              >
                <span className="font-mono text-sm text-text-muted">r{version.revision}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-text">
                    {version.author_login ?? 'Deleted user'}
                  </span>
                  <span
                    className="block text-sm text-text-faint"
                    title={formatDateTime(version.created_at)}
                  >
                    {formatRelativeTime(version.created_at)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {versions.hasNextPage && (
        <Button
          size="sm"
          variant="ghost"
          loading={versions.isFetchingNextPage}
          onClick={() => void versions.fetchNextPage()}
        >
          Load older versions
        </Button>
      )}

      {selected && (
        <VersionDialog
          pageId={pageId}
          summary={selected}
          currentRevision={revision}
          canRestore={isSaved}
          onClose={() => {
            setSelected(null);
          }}
        />
      )}
    </div>
  );
}
