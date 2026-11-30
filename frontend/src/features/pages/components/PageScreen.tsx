import { FileX } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useLocation } from 'react-router';

import { errorMessage, isApiError } from '@/api/ApiError';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { Skeleton } from '@/components/Skeleton';
import { useProjectAccessError } from '@/features/projects/hooks/useProjectAccessError';
import { accessErrorOf } from '@/lib/accessErrors';

import { useActivePageId } from '../hooks/useActivePageId';
import { usePage } from '../hooks/usePages';

/** The editor (CodeMirror, Markdown rendering, highlighting) is the heaviest part; load it on demand. */
const PageEditor = lazy(() =>
  import('@/features/editor/components/PageEditor').then((module) => ({
    default: module.PageEditor,
  })),
);

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-4 px-10 py-10">
      <Skeleton className="h-9 w-72" />
      <Skeleton className="h-4 w-full max-w-xl" />
      <Skeleton className="h-4 w-full max-w-lg" />
    </div>
  );
}

function PageUnavailable() {
  return (
    <div className="px-10 py-10">
      <EmptyState
        icon={FileX}
        title="This page is not available"
        description="It does not exist or was moved to the trash."
      />
    </div>
  );
}

function PageContent({ pageId }: { pageId: number }) {
  const page = usePage(pageId);
  const projectAccessError = useProjectAccessError();
  const location = useLocation();
  const isNew = (location.state as { focusTitle?: boolean } | null)?.focusTitle === true;

  if (page.isPending) return <PageSkeleton />;
  // An open editor stays mounted when a later fetch fails, so unsaved text is never dropped.
  if (!page.data) {
    if (isApiError(page.error) && page.error.status === 404) return <PageUnavailable />;
    return (
      <div className="px-10 py-10">
        <ErrorState message={errorMessage(page.error)} onRetry={() => void page.refetch()} />
      </div>
    );
  }

  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageEditor
        page={page.data}
        isNew={isNew}
        accessError={accessErrorOf(page.error) ?? projectAccessError}
      />
    </Suspense>
  );
}

export function PageScreen() {
  const pageId = useActivePageId();
  if (pageId === null) return <PageUnavailable />;
  return <PageContent key={pageId} pageId={pageId} />;
}
