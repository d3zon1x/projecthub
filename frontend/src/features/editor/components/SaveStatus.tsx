import { clsx } from 'clsx';
import { Ban, Check, CircleAlert, CloudOff } from 'lucide-react';

import { Spinner } from '@/components/Spinner';

import type { AutosaveState } from '../lib/autosave';

interface SaveStatusProps {
  state: AutosaveState;
  onRetry: () => void;
  onCopy: () => void;
}

const linkButton = 'rounded-sm text-accent underline underline-offset-2 hover:brightness-110';

export function SaveStatus({ state, onRetry, onCopy }: SaveStatusProps) {
  const base = 'flex items-center gap-1.5 text-sm whitespace-nowrap';
  let content;

  switch (state.status) {
    case 'saved':
      content = (
        <span className={clsx(base, 'text-text-faint')}>
          <Check aria-hidden className="size-3.5" />
          Saved
        </span>
      );
      break;
    case 'dirty':
      content = <span className={clsx(base, 'text-text-muted')}>Unsaved changes</span>;
      break;
    case 'saving':
      content = (
        <span className={clsx(base, 'text-text-muted')}>
          <Spinner className="size-3.5" />
          Saving…
        </span>
      );
      break;
    case 'conflict':
      content = (
        <span className={clsx(base, 'text-danger')}>
          <CircleAlert aria-hidden className="size-3.5" />
          Conflict
        </span>
      );
      break;
    case 'lost':
      content = (
        <span className={clsx(base, 'text-danger')} title={state.error?.detail}>
          <Ban aria-hidden className="size-3.5" />
          No access –
          <button type="button" onClick={onCopy} className={linkButton}>
            Copy text
          </button>
        </span>
      );
      break;
    case 'error': {
      const offline = state.error?.status === 0;
      const Icon = offline ? CloudOff : CircleAlert;
      content = (
        <span className={clsx(base, 'text-danger')} title={state.error?.detail}>
          <Icon aria-hidden className="size-3.5" />
          {offline ? 'Offline' : 'Save failed'} –
          <button type="button" onClick={onRetry} className={linkButton}>
            retry
          </button>
          ·
          <button type="button" onClick={onCopy} className={linkButton}>
            Copy text
          </button>
        </span>
      );
      break;
    }
  }

  return (
    <div role="status" aria-live="polite">
      {content}
    </div>
  );
}
