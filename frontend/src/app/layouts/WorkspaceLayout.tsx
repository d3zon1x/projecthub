import { Outlet, useParams } from 'react-router';

import { errorMessage, isApiError } from '@/api/ApiError';
import { ErrorState } from '@/components/ErrorState';
import { Skeleton } from '@/components/Skeleton';
import { useProject } from '@/features/projects/hooks/useProjects';
import { ProjectContext } from '@/features/projects/projectContext';
import { parseId } from '@/lib/ids';

import { NotFoundPage } from '../routes/NotFoundPage';
import { Sidebar } from './Sidebar';

function ProjectWorkspace({ projectId }: { projectId: number }) {
  const project = useProject(projectId);

  if (project.isPending) {
    return (
      <div className="flex h-full">
        <div className="flex w-sidebar flex-col gap-3 border-r border-border bg-sidebar p-3">
          <Skeleton className="h-7" />
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-5 w-32" />
        </div>
      </div>
    );
  }
  if (project.isError) {
    if (isApiError(project.error) && project.error.status === 404) return <NotFoundPage />;
    return (
      <main className="px-8 py-10">
        <ErrorState
          title="Cannot open this project"
          message={errorMessage(project.error)}
          onRetry={() => void project.refetch()}
        />
      </main>
    );
  }

  return (
    <ProjectContext value={project.data}>
      <div className="flex h-full">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Outlet />
        </div>
      </div>
    </ProjectContext>
  );
}

export function WorkspaceLayout() {
  const projectId = parseId(useParams().projectId);
  if (projectId === null) return <NotFoundPage />;
  return <ProjectWorkspace key={projectId} projectId={projectId} />;
}
