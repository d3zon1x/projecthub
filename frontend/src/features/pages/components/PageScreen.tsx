import { FileX } from 'lucide-react';

import { errorMessage, isApiError } from '@/api/ApiError';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { Skeleton } from '@/components/Skeleton';
import { MemberAvatars } from '@/features/members/components/MemberAvatars';
import { useCurrentProject } from '@/features/projects/hooks/useCurrentProject';

import { useActivePageId } from '../hooks/useActivePageId';
import { usePage } from '../hooks/usePages';
import { Breadcrumb } from './Breadcrumb';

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
  const project = useCurrentProject();
  const page = usePage(pageId);

  if (page.isPending) {
    return (
      <div className="flex flex-col gap-4 px-10 py-10">
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-4 w-full max-w-xl" />
        <Skeleton className="h-4 w-full max-w-lg" />
      </div>
    );
  }
  if (page.isError) {
    if (isApiError(page.error) && page.error.status === 404) return <PageUnavailable />;
    return (
      <div className="px-10 py-10">
        <ErrorState message={errorMessage(page.error)} onRetry={() => void page.refetch()} />
      </div>
    );
  }

  return (
    <>
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-border px-4">
        <div className="min-w-0 flex-1">
          <Breadcrumb projectId={project.id} pageId={pageId} title={page.data.title} />
        </div>
        <MemberAvatars />
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto px-10 py-10">
        <h1 className="text-h1 font-semibold text-text-strong">{page.data.title}</h1>
      </main>
    </>
  );
}

export function PageScreen() {
  const pageId = useActivePageId();
  if (pageId === null) return <PageUnavailable />;
  return <PageContent key={pageId} pageId={pageId} />;
}
