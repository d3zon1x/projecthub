import { Sparkles } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent } from 'react';

import { Button } from '@/components/Button';
import { Spinner } from '@/components/Spinner';

import type { AiRun } from '../hooks/useAiRun';
import { requestLabel } from '../lib/aiRequests';
import { wordDiff } from '../lib/wordDiff';

interface AiResultPanelProps {
  run: Exclude<AiRun, { status: 'idle' }>;
  /** Set when the result could not be applied because the original text changed meanwhile. */
  notice: string | null;
  onCancel: () => void;
  onAccept: () => void;
  onRetry: () => void;
  onCopy: () => void;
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
 * Shows the answer while it is written, then the changes against the original text. Nothing reaches
 * the page until Accept; Escape closes the panel like Reject.
 */
export function AiResultPanel({
  run,
  notice,
  onCancel,
  onAccept,
  onRetry,
  onCopy,
}: AiResultPanelProps) {
  const body = useRef<HTMLDivElement>(null);
  const label = requestLabel(run.job.request);
  const writtenText = run.status === 'writing' ? run.text : '';

  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [writtenText]);

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
    }
  };

  return (
    <section
      aria-label="AI result"
      onKeyDown={handleKeyDown}
      className="flex max-h-[60vh] flex-col rounded-md border border-border-strong bg-raised shadow-float"
    >
      <header className="flex items-center gap-2 border-b border-border px-3 py-2">
        <Sparkles aria-hidden className="size-4 shrink-0 text-accent" />
        <h2 className="min-w-0 flex-1 truncate font-medium text-text-strong">{label}</h2>
        <span role="status" className="flex items-center gap-1.5 text-sm text-text-muted">
          {run.status === 'writing' && (
            <>
              <Spinner className="size-3.5" />
              Writing…
            </>
          )}
          {run.status === 'done' && 'Review the changes'}
          {run.status === 'failed' && 'Not finished'}
        </span>
      </header>

      <div ref={body} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {run.status === 'writing' && (
          <p className="text-base whitespace-pre-wrap text-text">
            {run.text || <span className="text-text-faint">Waiting for the first words…</span>}
          </p>
        )}
        {run.status === 'done' && (
          <Diff
            original={run.job.placement === 'replace' ? run.job.original : ''}
            result={run.result}
          />
        )}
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

      <footer className="flex justify-end gap-2 border-t border-border px-3 py-2">
        {run.status === 'writing' && (
          <Button size="sm" onClick={onCancel}>
            Cancel
          </Button>
        )}
        {run.status === 'done' && notice && (
          <>
            <Button size="sm" onClick={onCopy}>
              Copy result
            </Button>
            <Button size="sm" variant="primary" autoFocus onClick={onCancel}>
              Close
            </Button>
          </>
        )}
        {run.status === 'done' && !notice && (
          <>
            <Button size="sm" variant="ghost" onClick={onCancel}>
              Reject
            </Button>
            <Button size="sm" onClick={onRetry}>
              Retry
            </Button>
            <Button size="sm" variant="primary" autoFocus onClick={onAccept}>
              Accept
            </Button>
          </>
        )}
        {run.status === 'failed' && (
          <>
            <Button size="sm" variant="ghost" onClick={onCancel}>
              Close
            </Button>
            <Button size="sm" variant="primary" autoFocus onClick={onRetry}>
              Retry
            </Button>
          </>
        )}
      </footer>
    </section>
  );
}
