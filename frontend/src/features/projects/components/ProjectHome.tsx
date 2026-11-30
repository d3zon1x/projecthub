import { Ban, FilePlus, FileText } from 'lucide-react';
import { Link, useNavigate } from 'react-router';

import { Button } from '@/components/Button';
import { buttonStyles } from '@/components/buttonStyles';
import { EmptyState } from '@/components/EmptyState';
import { useCreatePage, usePages } from '@/features/pages/hooks/usePages';
import { pagePath } from '@/lib/paths';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

import { useCurrentProject } from '../hooks/useCurrentProject';
import { useProjectAccessError } from '../hooks/useProjectAccessError';

export function ProjectHome() {
  const project = useCurrentProject();
  useDocumentTitle(project.name);
  const pages = usePages(project.id);
  const createPage = useCreatePage(project.id);
  const navigate = useNavigate();
  const accessError = useProjectAccessError();
  const hasPages = pages.isSuccess && pages.data.length > 0;

  if (accessError) {
    return (
      <main className="px-10 py-10">
        <EmptyState
          icon={Ban}
          title="You no longer have access to this project"
          description="You were removed from the project, or the project was deleted."
          action={
            <Link to="/" className={buttonStyles('secondary', 'sm')}>
              Go to projects
            </Link>
          }
        />
      </main>
    );
  }

  return (
    <main className="px-10 py-10">
      <EmptyState
        icon={hasPages ? FileText : FilePlus}
        title={hasPages ? 'Select a page' : 'No pages yet'}
        description={
          hasPages
            ? 'Open a page from the sidebar, or start a new one.'
            : 'Write the first page of this project in Markdown.'
        }
        action={
          <Button
            variant="primary"
            size="sm"
            loading={createPage.isPending}
            onClick={() => {
              createPage.mutate(null, {
                onSuccess: (page) => {
                  void navigate(pagePath(project.id, page.id), { state: { focusTitle: true } });
                },
              });
            }}
          >
            New page
          </Button>
        }
      />
    </main>
  );
}
