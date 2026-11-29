import { use } from 'react';

import type { Project } from '@/api/types';

import { ProjectContext } from '../projectContext';

export function useCurrentProject(): Project {
  const project = use(ProjectContext);
  if (!project) throw new Error('useCurrentProject must be used inside the project workspace');
  return project;
}
