import * as Dialog from '@radix-ui/react-dialog';
import { PanelLeft } from 'lucide-react';
import { useState } from 'react';
import { Outlet, useParams } from 'react-router';

import { errorMessage, isApiError } from '@/api/ApiError';
import { ErrorState } from '@/components/ErrorState';
import { IconButton } from '@/components/IconButton';
import { Skeleton } from '@/components/Skeleton';
import { useProject } from '@/features/projects/hooks/useProjects';
import { ProjectAccessErrorContext, ProjectContext } from '@/features/projects/projectContext';
import { accessErrorOf } from '@/lib/accessErrors';
import { parseId } from '@/lib/ids';

import { NotFoundPage } from '../routes/NotFoundPage';
import { Sidebar } from './Sidebar';

/** Below 1024px the sidebar is a drawer, opened from a slim bar above the page. */
function SidebarDrawer({ projectName }: { projectName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-sidebar px-2 lg:hidden">
        <Dialog.Trigger asChild>
          <IconButton icon={PanelLeft} label="Open sidebar" />
        </Dialog.Trigger>
        <span className="truncate font-medium text-text-strong">{projectName}</span>
      </div>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay lg:hidden" />
        <Dialog.Content
          aria-describedby={undefined}
          onClick={(event) => {
            // Following a link (a page, another project) closes the drawer.
            if ((event.target as Element).closest('a')) setOpen(false);
          }}
          className="fixed inset-y-0 left-0 z-50 shadow-float focus:outline-none lg:hidden"
        >
          <Dialog.Title className="sr-only">Sidebar</Dialog.Title>
          <Sidebar />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ProjectWorkspace({ projectId }: { projectId: number }) {
  const project = useProject(projectId);

  if (project.isPending) {
    return (
      <div className="flex h-full">
        <div className="hidden w-sidebar flex-col gap-3 border-r border-border bg-sidebar p-3 lg:flex">
          <Skeleton className="h-7" />
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-5 w-32" />
        </div>
      </div>
    );
  }
  // Once loaded, the workspace stays mounted even if the project later fails to load, so an open
  // editor keeps its text and can explain the lost access itself.
  if (!project.data) {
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
      <ProjectAccessErrorContext value={accessErrorOf(project.error)}>
        <div className="flex h-full">
          <div className="hidden lg:flex">
            <Sidebar />
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <SidebarDrawer projectName={project.data.name} />
            <Outlet />
          </div>
        </div>
      </ProjectAccessErrorContext>
    </ProjectContext>
  );
}

export function WorkspaceLayout() {
  const projectId = parseId(useParams().projectId);
  if (projectId === null) return <NotFoundPage />;
  return <ProjectWorkspace key={projectId} projectId={projectId} />;
}
