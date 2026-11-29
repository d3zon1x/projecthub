import { Plus } from 'lucide-react';
import { useNavigate } from 'react-router';

import { errorMessage } from '@/api/ApiError';
import { IconButton } from '@/components/IconButton';
import { Skeleton } from '@/components/Skeleton';
import { useCurrentProject } from '@/features/projects/hooks/useCurrentProject';
import { pagePath } from '@/lib/paths';

import { useCreatePage, usePages } from '../hooks/usePages';
import { PageTree } from './PageTree';

export function PagesSection() {
  const project = useCurrentProject();
  const pages = usePages(project.id);
  const createPage = useCreatePage(project.id);
  const navigate = useNavigate();

  return (
    <section aria-labelledby="pages-heading" className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-8 items-center justify-between pr-2 pl-3">
        <h2 id="pages-heading" className="text-xs font-medium text-text-faint uppercase">
          Pages
        </h2>
        <IconButton
          icon={Plus}
          label="New page"
          size="sm"
          disabled={createPage.isPending}
          onClick={() => {
            createPage.mutate(null, {
              onSuccess: (page) => {
                void navigate(pagePath(project.id, page.id), { state: { focusTitle: true } });
              },
            });
          }}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {pages.isPending && (
          <div className="flex flex-col gap-2 px-1 pt-1">
            {[0, 1, 2, 3].map((row) => (
              <Skeleton key={row} className="h-4" />
            ))}
          </div>
        )}
        {pages.isError && (
          <p role="alert" className="px-2 text-sm text-danger">
            {errorMessage(pages.error)}
          </p>
        )}
        {pages.isSuccess && pages.data.length === 0 && (
          <p className="px-2 text-sm text-text-faint">No pages yet.</p>
        )}
        {pages.isSuccess && pages.data.length > 0 && (
          <PageTree projectId={project.id} pages={pages.data} />
        )}
      </div>
    </section>
  );
}
