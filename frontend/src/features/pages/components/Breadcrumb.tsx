import { Link } from 'react-router';

import type { PageSummary } from '@/api/types';
import { pagePath } from '@/lib/paths';

import { usePages } from '../hooks/usePages';
import { ancestorsOf } from '../lib/tree';

interface BreadcrumbProps {
  projectId: number;
  pageId: number;
  title: string;
}

export function Breadcrumb({ projectId, pageId, title }: BreadcrumbProps) {
  const pages = usePages(projectId);
  const ancestors: PageSummary[] = pages.data ? ancestorsOf(pages.data, pageId) : [];

  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-base">
        {ancestors.map((ancestor) => (
          <li key={ancestor.id} className="flex min-w-0 items-center gap-1.5">
            <Link
              to={pagePath(projectId, ancestor.id)}
              className="max-w-40 truncate text-text-muted hover:text-text"
            >
              {ancestor.title || 'Untitled'}
            </Link>
            <span aria-hidden className="text-text-faint">
              /
            </span>
          </li>
        ))}
        <li aria-current="page" className="truncate text-text-strong">
          {title || 'Untitled'}
        </li>
      </ol>
    </nav>
  );
}
