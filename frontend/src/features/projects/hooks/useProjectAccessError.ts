import { use } from 'react';

import type { ApiError } from '@/api/ApiError';

import { ProjectAccessErrorContext } from '../projectContext';

export function useProjectAccessError(): ApiError | null {
  return use(ProjectAccessErrorContext);
}
