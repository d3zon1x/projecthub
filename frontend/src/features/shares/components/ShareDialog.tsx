import { Copy, Link2, Link2Off } from 'lucide-react';
import { useState } from 'react';

import { errorMessage } from '@/api/ApiError';
import type { ShareLink } from '@/api/types';
import { Button } from '@/components/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ErrorState } from '@/components/ErrorState';
import { IconButton } from '@/components/IconButton';
import { InlineError } from '@/components/InlineError';
import { Input } from '@/components/Input';
import { Modal } from '@/components/Modal';
import { SegmentedControl, type SegmentOption } from '@/components/SegmentedControl';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/toastStore';
import { formatDateTime, formatRelativeTime } from '@/lib/time';

import { useCreateShareLink, useRevokeShareLink, useShareLinks } from '../hooks/useShareLinks';
import { expiresAt, shareUrl, type ExpiryChoice } from '../lib/shareLinks';

type Scope = 'page' | 'subpages';

const SCOPES: readonly SegmentOption<Scope>[] = [
  { value: 'page', label: 'This page' },
  { value: 'subpages', label: 'With subpages' },
];

const EXPIRY_CHOICES: readonly SegmentOption<ExpiryChoice>[] = [
  { value: 'never', label: 'Never' },
  { value: '1', label: '1 day' },
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
];

interface ShareDialogProps {
  pageId: number;
  pageTitle: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

async function copyLink(url: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(url);
    toast.success('Link copied');
  } catch {
    toast.error('Copying failed. Select the link and copy it by hand.');
  }
}

/** The link that was just created: its token is not stored, so this is the only chance to copy it. */
function NewLink({ url }: { url: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-sm border border-accent/30 bg-bg p-3">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Input
            label="New link"
            readOnly
            value={url}
            className="font-mono text-sm"
            onFocus={(event) => {
              event.target.select();
            }}
          />
        </div>
        <Button variant="primary" onClick={() => void copyLink(url)}>
          <Copy aria-hidden className="size-3.5" />
          Copy
        </Button>
      </div>
      <p className="text-sm text-text-muted">
        Copy the link now: it is shown only once. Anyone with it can read the page without signing
        in.
      </p>
    </div>
  );
}

function linkDescription(link: ShareLink): string {
  const creator = link.created_by ?? 'a former member';
  const expiry = link.expires_at ? `expires ${formatDateTime(link.expires_at)}` : 'never expires';
  return `Created by ${creator} ${formatRelativeTime(link.created_at)} · ${expiry}`;
}

export function ShareDialog({ pageId, pageTitle, open, onOpenChange }: ShareDialogProps) {
  const links = useShareLinks(pageId);
  const createLink = useCreateShareLink(pageId);
  const revokeLink = useRevokeShareLink(pageId);
  const [scope, setScope] = useState<Scope>('page');
  const [expiry, setExpiry] = useState<ExpiryChoice>('never');
  const [newUrl, setNewUrl] = useState<string | null>(null);
  const [linkToRevoke, setLinkToRevoke] = useState<ShareLink | null>(null);

  const create = () => {
    setNewUrl(null);
    createLink.mutate(
      { include_subpages: scope === 'subpages', expires_at: expiresAt(expiry) },
      {
        onSuccess: (created) => {
          setNewUrl(shareUrl(created.token));
        },
      },
    );
  };

  const revoke = () => {
    if (!linkToRevoke) return;
    revokeLink.mutate(linkToRevoke.id, {
      onSuccess: () => {
        toast.success('Link revoked');
        setLinkToRevoke(null);
      },
      onError: (error) => {
        toast.error(errorMessage(error));
      },
    });
  };

  return (
    <>
      <Modal
        open={open}
        onOpenChange={(isOpen) => {
          if (!isOpen) setNewUrl(null);
          onOpenChange(isOpen);
        }}
        title="Share page"
        description={pageTitle || 'Untitled'}
      >
        <div className="flex flex-col gap-5">
          <section aria-label="Create a link" className="flex flex-col gap-3">
            <p className="text-base text-text-muted">
              A read-only link: people who open it see the page without signing in and cannot edit
              it.
            </p>
            <div className="flex flex-col items-start gap-1.5">
              <span className="text-sm font-medium text-text-muted">Share</span>
              <SegmentedControl label="Share" value={scope} options={SCOPES} onChange={setScope} />
            </div>
            <div className="flex flex-col items-start gap-1.5">
              <span className="text-sm font-medium text-text-muted">Expires</span>
              <SegmentedControl
                label="Expires"
                value={expiry}
                options={EXPIRY_CHOICES}
                onChange={setExpiry}
              />
            </div>
            <div>
              <Button variant="primary" loading={createLink.isPending} onClick={create}>
                <Link2 aria-hidden className="size-3.5" />
                Create link
              </Button>
            </div>
            <InlineError message={createLink.isError ? errorMessage(createLink.error) : null} />
            {newUrl && <NewLink url={newUrl} />}
          </section>

          <section aria-labelledby="active-links" className="flex flex-col gap-2">
            <h3 id="active-links" className="text-sm font-medium text-text-muted">
              Active links
            </h3>
            {links.isPending && <Skeleton className="h-10" />}
            {links.isError && (
              <ErrorState
                message={errorMessage(links.error)}
                onRetry={() => void links.refetch()}
              />
            )}
            {links.isSuccess && links.data.length === 0 && (
              <p className="text-base text-text-faint">No active links.</p>
            )}
            {links.isSuccess && links.data.length > 0 && (
              <ul aria-label="Active links" className="flex flex-col">
                {links.data.map((link) => (
                  <li
                    key={link.id}
                    className="flex items-center gap-2.5 border-b border-border py-2 last:border-b-0"
                  >
                    <Link2 aria-hidden className="size-4 shrink-0 text-text-faint" />
                    <div className="min-w-0 flex-1">
                      <p className="text-text">
                        {link.include_subpages ? 'Page with subpages' : 'This page only'}
                      </p>
                      <p className="truncate text-sm text-text-muted">{linkDescription(link)}</p>
                    </div>
                    <IconButton
                      icon={Link2Off}
                      label="Revoke link"
                      size="sm"
                      onClick={() => {
                        setLinkToRevoke(link);
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </Modal>
      <ConfirmDialog
        open={linkToRevoke !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setLinkToRevoke(null);
        }}
        title="Revoke link?"
        message="People who have this link will no longer be able to open the page."
        confirmLabel="Revoke"
        pending={revokeLink.isPending}
        onConfirm={revoke}
      />
    </>
  );
}
