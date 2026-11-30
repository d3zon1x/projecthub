import { createContext } from 'react';

import type { ApiError } from '@/api/ApiError';
import type { Project } from '@/api/types';

/** The project open in the workspace; provided once it has loaded. */
export const ProjectContext = createContext<Project | null>(null);

/** Set when the project was loaded but later answered 403/404: the user lost access to it. */
export const ProjectAccessErrorContext = createContext<ApiError | null>(null);
