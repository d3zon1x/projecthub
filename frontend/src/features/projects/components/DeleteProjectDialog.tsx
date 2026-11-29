import { errorMessage } from '@/api/ApiError';
import type { Project } from '@/api/types';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { toast } from '@/components/toastStore';

import { useDeleteProject } from '../hooks/useProjects';

interface DeleteProjectDialogProps {
  project: Project;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}

export function DeleteProjectDialog({
  project,
  open,
  onOpenChange,
  onDeleted,
}: DeleteProjectDialogProps) {
  const deleteProject = useDeleteProject();

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Delete project?"
      message={
        <>
          <strong className="font-medium text-text">{project.name}</strong>, all of its pages,
          versions and attachments will be deleted for good. This cannot be undone.
        </>
      }
      confirmLabel="Delete project"
      pending={deleteProject.isPending}
      onConfirm={() => {
        deleteProject.mutate(project.id, {
          onSuccess: () => {
            toast.success(`Project “${project.name}” deleted`);
            onOpenChange(false);
            onDeleted?.();
          },
          onError: (error) => {
            toast.error(errorMessage(error));
          },
        });
      }}
    />
  );
}
