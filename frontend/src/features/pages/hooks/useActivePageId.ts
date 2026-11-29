import { useParams } from 'react-router';

import { parseId } from '@/lib/ids';

/** The page open in the workspace, from the URL; `null` on the project's home. */
export function useActivePageId(): number | null {
  return parseId(useParams().pageId);
}
