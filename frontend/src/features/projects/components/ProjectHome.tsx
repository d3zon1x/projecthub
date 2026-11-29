import { FileText } from 'lucide-react';

import { EmptyState } from '@/components/EmptyState';

import { useCurrentProject } from '../hooks/useCurrentProject';

export function ProjectHome() {
  const project = useCurrentProject();
  return (
    <main className="px-8 py-10">
      <EmptyState
        icon={FileText}
        title={project.name}
        description={project.description || 'Pages of this project will appear in the sidebar.'}
      />
    </main>
  );
}
