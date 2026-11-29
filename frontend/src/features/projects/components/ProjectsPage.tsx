import { FolderPlus, Plus } from 'lucide-react';
import { useState } from 'react';

import { errorMessage } from '@/api/ApiError';
import type { Project } from '@/api/types';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { Logo } from '@/components/Logo';
import { Skeleton } from '@/components/Skeleton';
import { AccountMenu } from '@/features/auth/components/AccountMenu';
import { MembersDialog } from '@/features/members/components/MembersDialog';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

import { useProjects } from '../hooks/useProjects';
import { DeleteProjectDialog } from './DeleteProjectDialog';
import { CreateProjectDialog, EditProjectDialog } from './ProjectDialogs';
import { ProjectRow, type ProjectAction } from './ProjectRow';

interface OpenAction {
  action: ProjectAction;
  project: Project;
}

function ProjectListSkeleton() {
  return (
    <ul aria-label="Loading projects" className="divide-y divide-border">
      {[0, 1, 2, 3].map((row) => (
        <li key={row} className="flex items-center gap-3 px-3 py-3">
          <Skeleton className="size-7" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-40" />
            <Skeleton className="h-3 w-72 max-w-full" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ProjectsPage() {
  useDocumentTitle('Projects');
  const projects = useProjects();
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<OpenAction | null>(null);

  const closeAction = (isOpen: boolean) => {
    if (!isOpen) setOpen(null);
  };
  const newProjectButton = (
    <Button
      variant="primary"
      size="sm"
      onClick={() => {
        setCreating(true);
      }}
    >
      <Plus aria-hidden className="size-3.5" />
      New project
    </Button>
  );

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border bg-sidebar px-4">
        <Logo />
        <AccountMenu />
      </header>
      <main className="mx-auto w-full max-w-4xl px-6 py-8">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h1 className="text-h2 font-semibold text-text-strong">
            Projects
            {projects.isSuccess && projects.data.length > 0 && (
              <span className="ml-2 text-base font-normal text-text-faint">
                {projects.data.length}
              </span>
            )}
          </h1>
          {projects.isSuccess && projects.data.length > 0 && newProjectButton}
        </div>

        {projects.isPending && (
          <div className="rounded-md border border-border">
            <ProjectListSkeleton />
          </div>
        )}
        {projects.isError && (
          <ErrorState
            title="Could not load projects"
            message={errorMessage(projects.error)}
            onRetry={() => void projects.refetch()}
          />
        )}
        {projects.isSuccess && projects.data.length === 0 && (
          <EmptyState
            icon={FolderPlus}
            title="No projects yet"
            description="Create a project to start writing pages, or ask a project owner to add you."
            action={newProjectButton}
          />
        )}
        {projects.isSuccess && projects.data.length > 0 && (
          <ul
            aria-label="Projects"
            className="divide-y divide-border overflow-hidden rounded-md border border-border"
          >
            {projects.data.map((project) => (
              <ProjectRow
                key={project.id}
                project={project}
                onAction={(action, target) => {
                  setOpen({ action, project: target });
                }}
              />
            ))}
          </ul>
        )}
      </main>

      <CreateProjectDialog open={creating} onOpenChange={setCreating} />
      {open?.action === 'edit' && (
        <EditProjectDialog project={open.project} open onOpenChange={closeAction} />
      )}
      {open?.action === 'members' && (
        <MembersDialog project={open.project} open onOpenChange={closeAction} />
      )}
      {open?.action === 'delete' && (
        <DeleteProjectDialog project={open.project} open onOpenChange={closeAction} />
      )}
    </div>
  );
}
