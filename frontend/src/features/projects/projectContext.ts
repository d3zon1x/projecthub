import { createContext } from 'react';

import type { Project } from '@/api/types';

/** The project open in the workspace; provided once it has loaded. */
export const ProjectContext = createContext<Project | null>(null);
