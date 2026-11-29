import { useNavigate } from 'react-router';

import { errorMessage } from '@/api/ApiError';
import type { Project } from '@/api/types';
import { Modal } from '@/components/Modal';
import { toast } from '@/components/toastStore';

import { useCreateProject, useUpdateProject } from '../hooks/useProjects';
import { ProjectForm } from './ProjectForm';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateProjectDialog({ open, onOpenChange }: DialogProps) {
  const navigate = useNavigate();
  const createProject = useCreateProject();

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="New project">
      <ProjectForm
        initialValues={{ name: '', description: '' }}
        submitLabel="Create project"
        pending={createProject.isPending}
        serverError={createProject.isError ? errorMessage(createProject.error) : null}
        onCancel={() => {
          onOpenChange(false);
        }}
        onSubmit={(values) => {
          createProject.mutate(values, {
            onSuccess: (project) => {
              toast.success(`Project “${project.name}” created`);
              onOpenChange(false);
              void navigate(`/projects/${project.id}`);
            },
          });
        }}
      />
    </Modal>
  );
}

export function EditProjectDialog({
  project,
  open,
  onOpenChange,
}: DialogProps & { project: Project }) {
  const updateProject = useUpdateProject(project.id);

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Edit project">
      <ProjectForm
        initialValues={{ name: project.name, description: project.description }}
        submitLabel="Save"
        pending={updateProject.isPending}
        serverError={updateProject.isError ? errorMessage(updateProject.error) : null}
        onCancel={() => {
          onOpenChange(false);
        }}
        onSubmit={(values) => {
          updateProject.mutate(values, {
            onSuccess: () => {
              toast.success('Project updated');
              onOpenChange(false);
            },
          });
        }}
      />
    </Modal>
  );
}
