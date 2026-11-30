import { useEffect, useRef } from 'react';

import { Button } from '@/components/Button';
import { Spinner } from '@/components/Spinner';

import type { AiRun } from '../hooks/useAiRun';
import { requestLabel } from '../lib/aiRequests';
import { wordDiff } from '../lib/wordDiff';

interface AiResultPanelProps {
  run: Exclude<AiRun, { status: 'idle' }>;
  /** Set when the result could not be applied because the original text changed meanwhile. */
  notice: string | null;
  /** Stop writing, or put the result away (Reject, Discard, Close). */
  onDismiss: () => void;
  onAccept: () => void;
  onRetry: () => void;
  onCopy: () => void;
  onCreatePage: () => void;
  creatingPage: boolean;
}

function Diff({ original, result }: { original: string; result: string }) {
  return (
    <p className="text-base whitespace-pre-wrap text-text">
      {wordDiff(original, result).map((part, index) =>
        part.kind === 'same' ? (
          <span key={index}>{part.text}</span>
        ) : part.kind === 'added' ? (
          <ins key={index} className="rounded-sm bg-accent-soft text-text-strong no-underline">
            {part.text}
          </ins>
        ) : (
          <del key={index} className="text-danger line-through">
            {part.text}
          </del>
        ),
      )}
    </p>
  );
}

/**
 * The answer while it is written, then the changes against the original text (or, for a new subpage,
 * its Markdown). Nothing reaches the page until Accept or Create page.
 */
export function AiResultPanel({
  run,
  notice,
  onDismiss,
  onAccept,
  onRetry,
  onCopy,
  onCreatePage,
  creatingPage,
}: AiResultPanelProps) {
  const section = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const label = requestLabel(run.job.request);
  const writtenText = run.status === 'writing' ? run.text : '';
  const newPage = run.job.placement === 'page';

  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [writtenText]);

  // When the answer is ready, its main button takes focus, unless the user is busy elsewhere (typing in
  // the editor): a keystroke meant for the text must not accept the result.
  useEffect(() => {
    if (run.status === 'writing') return;
    const active = document.activeElement;
    const drawer = section.current?.closest('[role="dialog"]');
    if (!active || active === document.body || drawer?.contains(active)) primary.current?.focus();
  }, [run.status, notice]);

  return (
    <section
      ref={section}
      aria-label="AI result"
      className="flex max-h-[50vh] flex-col rounded-md border border-border-strong bg-bg"
    >
      <header className="flex items-center gap-2 border-b border-border px-3 py-2">
        <h3 className="min-w-0 flex-1 truncate font-medium text-text-strong">{label}</h3>
        <span role="status" className="flex items-center gap-1.5 text-sm text-text-muted">
          {run.status === 'writing' && (
            <>
              <Spinner className="size-3.5" />
              Writing…
            </>
          )}
          {run.status === 'done' && (newPage ? 'Review the page' : 'Review the changes')}
          {run.status === 'failed' && 'Not finished'}
        </span>
      </header>

      <div ref={body} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {run.status === 'writing' && (
          <p className="text-base whitespace-pre-wrap text-text">
            {run.text || <span className="text-text-faint">Waiting for the first words…</span>}
          </p>
        )}
        {run.status === 'done' &&
          (newPage ? (
            <pre className="font-mono text-sm whitespace-pre-wrap text-text">{run.result}</pre>
          ) : (
            <Diff
              original={run.job.placement === 'replace' ? run.job.original : ''}
              result={run.result}
            />
          ))}
        {run.status === 'failed' && (
          <p role="alert" className="text-base text-danger">
            {run.message}
          </p>
        )}
        {notice && (
          <p role="alert" className="mt-3 rounded-sm bg-danger-soft px-2.5 py-2 text-sm text-text">
            {notice}
          </p>
        )}
      </div>

      <footer className="flex flex-wrap justify-end gap-2 border-t border-border px-3 py-2">
        {run.status === 'writing' && (
          <Button size="sm" onClick={onDismiss}>
            Cancel
          </Button>
        )}
        {run.status === 'done' && newPage && (
          <>
            <Button size="sm" variant="ghost" onClick={onDismiss}>
              Discard
            </Button>
            <Button
              size="sm"
              variant="primary"
              ref={primary}
              loading={creatingPage}
              onClick={onCreatePage}
            >
              Create page
            </Button>
          </>
        )}
        {run.status === 'done' && !newPage && notice && (
          <>
            <Button size="sm" onClick={onCopy}>
              Copy result
            </Button>
            <Button ref={primary} size="sm" variant="primary" onClick={onDismiss}>
              Close
            </Button>
          </>
        )}
        {run.status === 'done' && !newPage && !notice && (
          <>
            <Button size="sm" variant="ghost" onClick={onDismiss}>
              Reject
            </Button>
            <Button size="sm" onClick={onRetry}>
              Retry
            </Button>
            <Button ref={primary} size="sm" variant="primary" onClick={onAccept}>
              Accept
            </Button>
          </>
        )}
        {run.status === 'failed' && (
          <>
            <Button size="sm" variant="ghost" onClick={onDismiss}>
              Close
            </Button>
            <Button ref={primary} size="sm" variant="primary" onClick={onRetry}>
              Retry
            </Button>
          </>
        )}
      </footer>
    </section>
  );
}
