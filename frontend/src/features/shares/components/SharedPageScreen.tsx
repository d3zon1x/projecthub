import { FileDown, FileText, Files, LinkIcon } from 'lucide-react';
import { useCallback } from 'react';
import { Link, useParams } from 'react-router';

import { errorMessage, isApiError } from '@/api/ApiError';
import type { SharedPage } from '@/api/types';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { Logo } from '@/components/Logo';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/Menu';
import { buttonStyles } from '@/components/buttonStyles';
import { Skeleton } from '@/components/Skeleton';
import { MarkdownPreview } from '@/features/editor/components/MarkdownPreview';
import { PublicAttachmentUrlContext } from '@/features/editor/lib/publicAttachments';
import { ancestorsOf, siblingsOf } from '@/features/pages/lib/tree';
import { parseId } from '@/lib/ids';
import { formatDateTime } from '@/lib/time';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

import { useSharedPage, useSharedPdf } from '../hooks/useSharedPage';
import { sharedAttachmentUrl, sharedPagePath } from '../lib/shareLinks';

/** "Download PDF" for the page on screen; with subpages to include, it asks which. */
function DownloadPdf({ token, shared }: { token: string; shared: SharedPage }) {
  const pdf = useSharedPdf(token);
  const pageId = shared.page.id === shared.root_page_id ? null : shared.page.id;
  const hasSubpages = siblingsOf(shared.pages, shared.page.id).length > 0;
  const download = (includeSubpages: boolean) => {
    pdf.mutate({ pageId, includeSubpages });
  };

  if (!hasSubpages) {
    return (
      <Button
        size="sm"
        loading={pdf.isPending}
        onClick={() => {
          download(false);
        }}
      >
        <FileDown aria-hidden className="size-3.5" />
        Download PDF
      </Button>
    );
  }
  return (
    <Menu>
      <MenuTrigger
        disabled={pdf.isPending}
        aria-busy={pdf.isPending || undefined}
        className={buttonStyles('secondary', 'sm')}
      >
        <FileDown aria-hidden className="size-3.5" />
        {pdf.isPending ? 'Preparing PDF…' : 'Download PDF'}
      </MenuTrigger>
      <MenuContent align="end">
        <MenuItem
          icon={FileDown}
          onSelect={() => {
            download(false);
          }}
        >
          This page
        </MenuItem>
        <MenuItem
          icon={Files}
          onSelect={() => {
            download(true);
          }}
        >
          This page and its subpages
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

function Header({ token = '', shared }: { token?: string; shared?: SharedPage | undefined }) {
  const ancestors = shared ? ancestorsOf(shared.pages, shared.page.id) : [];
  return (
    <header className="flex h-11 shrink-0 items-center gap-4 border-b border-border px-4">
      <Logo />
      {shared && (
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
          <ol className="flex min-w-0 items-center gap-1.5 text-base">
            {ancestors.map((ancestor) => (
              <li key={ancestor.id} className="flex min-w-0 items-center gap-1.5">
                <Link
                  to={sharedPagePath(
                    token,
                    ancestor.id === shared.root_page_id ? undefined : ancestor.id,
                  )}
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
              {shared.page.title || 'Untitled'}
            </li>
          </ol>
        </nav>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {shared && <DownloadPdf token={token} shared={shared} />}
        <span className="rounded-sm border border-border-strong px-1.5 text-sm text-text-muted">
          Read-only
        </span>
      </div>
    </header>
  );
}

/** The current page's direct subpages, so every page the link includes can be reached. */
function Subpages({ token, shared }: { token: string; shared: SharedPage }) {
  const children = siblingsOf(shared.pages, shared.page.id);
  if (children.length === 0) return null;

  return (
    <nav aria-labelledby="subpages" className="mt-12 border-t border-border pt-6">
      <h2 id="subpages" className="mb-2 text-sm font-medium text-text-muted">
        Subpages
      </h2>
      <ul className="flex flex-col">
        {children.map((child) => (
          <li key={child.id}>
            <Link
              to={sharedPagePath(token, child.id)}
              className="flex h-8 items-center gap-2 rounded-sm px-2 text-text hover:bg-hover"
            >
              <FileText aria-hidden className="size-4 shrink-0 text-text-faint" />
              <span className="truncate">{child.title || 'Untitled'}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function LinkNotAvailable() {
  return (
    <EmptyState
      icon={LinkIcon}
      title="This link is not available"
      description="It may have expired or been revoked, or the page was removed. Ask the person who shared it for a new link."
    />
  );
}

function Unavailable({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (isApiError(error) && error.status === 404) return <LinkNotAvailable />;
  if (isApiError(error) && error.status === 429) {
    return (
      <ErrorState
        title="Too many requests"
        message="This page was opened too often in a short time. Wait a minute and try again."
        onRetry={onRetry}
      />
    );
  }
  return <ErrorState message={errorMessage(error)} onRetry={onRetry} />;
}

function SharedPageView({ token, pageId }: { token: string; pageId: number | null }) {
  const shared = useSharedPage(token, pageId);
  const attachmentUrl = useCallback(
    (attachmentId: number) => sharedAttachmentUrl(token, attachmentId),
    [token],
  );
  useDocumentTitle(shared.data && (shared.data.page.title || 'Untitled'));

  return (
    <div className="flex h-full flex-col bg-bg">
      <meta name="robots" content="noindex" />
      <Header token={token} shared={shared.data} />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-10 pt-8 pb-24">
          {shared.isPending && (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-9 w-72" />
              <Skeleton className="h-4 w-full max-w-xl" />
              <Skeleton className="h-4 w-full max-w-lg" />
            </div>
          )}
          {shared.isError && (
            <Unavailable error={shared.error} onRetry={() => void shared.refetch()} />
          )}
          {shared.isSuccess && (
            <article>
              <h1 className="text-h1 font-semibold text-text-strong">
                {shared.data.page.title || 'Untitled'}
              </h1>
              <p className="mt-1 mb-6 text-sm text-text-faint">
                Updated {formatDateTime(shared.data.page.updated_at)}
              </p>
              <PublicAttachmentUrlContext value={attachmentUrl}>
                <MarkdownPreview content={shared.data.page.content_md} />
              </PublicAttachmentUrlContext>
              <Subpages token={token} shared={shared.data} />
            </article>
          )}
        </div>
      </main>
    </div>
  );
}

/** A page opened through a share link: read-only, no sign-in, no workspace around it. */
export function SharedPageScreen() {
  const { token = '', pageId } = useParams();
  const parsedPageId = pageId === undefined ? null : parseId(pageId);
  if (pageId !== undefined && parsedPageId === null) {
    return (
      <div className="flex h-full flex-col bg-bg">
        <meta name="robots" content="noindex" />
        <Header />
        <main className="mx-auto w-full max-w-3xl px-10 pt-8">
          <LinkNotAvailable />
        </main>
      </div>
    );
  }
  return <SharedPageView key={`${token}/${pageId ?? ''}`} token={token} pageId={parsedPageId} />;
}
