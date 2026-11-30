import { clsx } from 'clsx';
import { Bot } from 'lucide-react';
import { useId } from 'react';

import { Tooltip } from '@/components/Tooltip';

interface AiButtonProps {
  enabled: boolean;
  /** The server has not said yet whether AI is configured. */
  checking: boolean;
  /** The drawer shows the AI tab. */
  active: boolean;
  onOpen: () => void;
}

/**
 * Opens the AI tab of the page drawer. It is always shown; without AI it stays focusable but disabled
 * (`aria-disabled`), so its tooltip and the screen reader can still say why.
 */
export function AiButton({ enabled, checking, active, onOpen }: AiButtonProps) {
  const reasonId = useId();
  const reason = checking
    ? 'Checking whether AI is available'
    : 'AI is not configured on this server';
  return (
    <>
      <Tooltip content={enabled ? 'AI assistant' : reason}>
        <button
          type="button"
          aria-pressed={active}
          aria-disabled={!enabled || undefined}
          aria-describedby={enabled ? undefined : reasonId}
          onClick={enabled ? onOpen : undefined}
          className={clsx(
            'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-sm px-2 text-base font-medium text-text-muted transition-colors',
            'hover:bg-hover hover:text-text aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
            'aria-disabled:hover:bg-transparent aria-disabled:hover:text-text-muted',
            active && 'bg-active text-text',
          )}
        >
          <Bot aria-hidden className="size-4" />
          AI
        </button>
      </Tooltip>
      {!enabled && (
        <span id={reasonId} className="sr-only">
          {reason}
        </span>
      )}
    </>
  );
}
