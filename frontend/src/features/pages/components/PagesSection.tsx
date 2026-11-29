import { clsx } from 'clsx';
import { FileUp, Plus } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import { useNavigate } from 'react-router';

import { errorMessage } from '@/api/ApiError';
import { IconButton } from '@/components/IconButton';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/toastStore';
import { useCurrentProject } from '@/features/projects/hooks/useCurrentProject';
import { pagePath } from '@/lib/paths';

import { useImportPage } from '../hooks/useMarkdownFiles';
import { useCreatePage, usePages } from '../hooks/usePages';
import { PageTree } from './PageTree';

export function PagesSection() {
  const project = useCurrentProject();
  const pages = usePages(project.id);
  const createPage = useCreatePage(project.id);
  const importPage = useImportPage(project.id);
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);

  /** Import every `.md` file; a single imported page is opened right away. */
  const importFiles = async (files: readonly File[]) => {
    const markdown = files.filter((file) => file.name.toLowerCase().endsWith('.md'));
    files
      .filter((file) => !markdown.includes(file))
      .forEach((file) => {
        toast.error(`${file.name}: only .md files can be imported`);
      });
    const results = await Promise.allSettled(markdown.map((file) => importPage.mutateAsync(file)));
    const imported = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    const [first] = imported;
    if (imported.length === 1 && first) void navigate(pagePath(project.id, first.id));
  };

  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');

  return (
    <section
      aria-labelledby="pages-heading"
      onDragOver={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setDropping(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setDropping(false);
        void importFiles([...event.dataTransfer.files]);
      }}
      className={clsx(
        'flex min-h-0 flex-1 flex-col',
        dropping &&
          'rounded-sm bg-accent-soft outline-1 -outline-offset-1 outline-accent outline-dashed',
      )}
    >
      <div className="flex h-8 items-center justify-between pr-2 pl-3">
        <h2 id="pages-heading" className="text-xs font-medium text-text-faint uppercase">
          Pages
        </h2>
        <div className="flex">
          <IconButton
            icon={FileUp}
            label="Import Markdown files"
            size="sm"
            disabled={importPage.isPending}
            onClick={() => {
              fileInput.current?.click();
            }}
          />
          <input
            ref={fileInput}
            type="file"
            accept=".md"
            multiple
            hidden
            aria-label="Markdown files to import"
            onChange={(event) => {
              void importFiles([...(event.target.files ?? [])]);
              event.target.value = '';
            }}
          />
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
          <p className="px-2 text-sm text-text-faint">
            No pages yet. Create one or drop .md files here.
          </p>
        )}
        {pages.isSuccess && pages.data.length > 0 && (
          <PageTree projectId={project.id} pages={pages.data} />
        )}
      </div>
    </section>
  );
}
